const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const { promisify } = require("node:util");

// Run the actual RC4 tick and IPC handlers with a local transport and printer.
async function harness() {
  const controls = { failure: 0, ready: true, payRequests: 0, beats: 0, health: 0 };
  const handlers = {};
  const frame = { url: "https://example.invalid/foodkiosk/" };
  const sender = { mainFrame: frame, on() {}, setWindowOpenHandler() {} };
  const event = { sender, senderFrame: frame };
  const timers = [];
  function execFile() {}
  execFile[promisify.custom] = async () => ({
    stdout: JSON.stringify([{ Name: "Receipt", Default: true, PrinterStatus: 3, WorkOffline: !controls.ready }]),
  });
  const electron = {
    app: { isPackaged: true, whenReady: async () => {}, on() {}, setLoginItemSettings() {} },
    ipcMain: { handle: (name, fn) => { handlers[name] = fn; } },
    BrowserWindow: class {
      webContents = sender;
      loadURL() { return Promise.resolve(); }
      isDestroyed() { return false; }
    },
    net: { fetch: async (url, options) => {
      assert.equal(options.method, "POST");
      assert.equal(options.headers["x-kiosk-key"], "fixture");
      assert.equal(options.redirect, "error");
      if (url.endsWith("/devices/heartbeat")) {
        controls.beats++;
        if (controls.failure === "disconnect") throw new Error("network interrupted");
        if (controls.failure) return new Response("Service error", { status: controls.failure });
        return Response.json({ restaurantId: "shop", kioskId: "kiosk" });
      }
      if (url.endsWith("/payments/create")) {
        controls.payRequests++;
        return Response.json({ id: "qr_test", expiresAt: Date.now()+90000 });
      }
      throw Error("Unexpected request");
    }},
  };
  const stubs = {
    electron, "node:child_process": { execFile },
    "./operator.cjs": { protectKiosk: () => () => false },
    "./setup.cjs": { loadProfile: () => ({ site: frame.url, api: frame.url + "api", key: "fixture", autoPrinter: true }) },
    "./printer.cjs": require("../../desktop/printer.cjs"),
    "./exit-guard.cjs": require("../../desktop/exit-guard.cjs"),
  };
  const ctx = {
    module: {exports:{}}, __dirname, AbortSignal, URL, console, process,
    require: id => stubs[id] || require(id),
    fetch: () => { controls.health++; throw Error("HEAD not allowed"); },
    setTimeout: (fn,ms) => timers.push({fn,ms}),
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,"main.cjs"),"utf8"),ctx);
  await ctx.module.exports.start({ build: { version:"fixture" }, startUpdates: () => ({ status: () => "Current" }) });
  await new Promise(resolve=>setImmediate(resolve));
  return Object.assign(controls,{
    tick: async () => { const {fn,ms} = timers.shift(); await fn(); return ms; },
    status: () => handlers["device:status"](event),
    pay: () => handlers["device:payment"](event,"create",{}),
  });
}
test("Authenticated heartbeat replaces HEAD checks, misses retry, restored service can create one QR",async()=>{
  const device=await harness();
  assert.equal(device.status().issue,null);
  device.failure="disconnect";
  await device.tick();
  assert.equal(device.status().issue,null);
  await assert.rejects(device.pay(),/Reconnecting/);
  assert.equal(await device.tick(),1000);
  assert.match(device.status().issue,/Reconnecting/);
  assert.equal(device.payRequests,0);
  device.failure=0;
  await device.tick();
  assert.equal(device.status().issue,null);
  assert.equal((await device.pay()).id,"qr_test");
  await assert.rejects(device.pay(),/Finish/);
  assert.equal(device.payRequests,1);
  assert.equal(device.health,0);
});
test("Access, service and printer faults stay distinct and block new payments",async()=>{
  const device=await harness();
  device.failure=403;
  await device.tick();
  assert.match(device.status().issue,/access/);
  device.failure=503;
  await device.tick();
  assert.match(device.status().issue,/service unavailable/);
  device.failure=0;
  device.ready=false;
  await device.tick();
  assert.equal(device.status().issue,"Printer issue");
  await assert.rejects(device.pay(),/Printer issue/);
  assert.equal(device.payRequests,0);
  device.ready=true;
  await device.tick();
  assert.equal(device.status().issue,null);
});
