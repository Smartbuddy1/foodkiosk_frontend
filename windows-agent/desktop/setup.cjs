const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

function endpoints(site, api) {
  const parse = value => {
    const u = new URL(value.trim());
    if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash)
      throw new Error("Enter HTTPS addresses without credentials, query strings or fragments.");
    return u;
  };
  const web = parse(site);
  if (web.pathname === "/") web.pathname = "/foodkiosk/";
  if (!web.pathname.endsWith("/")) web.pathname += "/";
  if (web.pathname !== "/foodkiosk/") throw new Error("Use the site address ending in /foodkiosk/.");
  const service = parse(api.trim() || new URL("api", web).href);
  if (service.pathname === "/") service.pathname = "/api";
  const base = service.href.replace(/\/+$/, "");
  if (!base.endsWith("/api")) throw new Error("Use the Food API address ending in /api.");
  return { site: web.href, api: base };
}

async function checkServer(config, request = fetch) {
  const get = async url => {
    const res = await request(url, { redirect: "error", signal: AbortSignal.timeout(12000) });
    if (!res.ok) throw new Error("Server returned HTTP " + res.status + " for " + url);
    return res;
  };
  const [page, health, settings] = await Promise.all([
    get(config.site).then(r => r.text()),
    get(config.api + "/health").then(r => r.json()),
    get(config.site + "food-config.js").then(r => r.text()),
  ]);
  if (!health.ok || health.service !== "food-kiosk-api")
    throw new Error("This address did not return Food API health.");
  if (!page.includes('name="food-kiosk-mode" content="production"'))
    throw new Error("Deploy this kit's paired frontend first. Browser demos cannot take kiosk orders.");
  const origin = settings.match(/window\.FOOD_API_ORIGIN\s*=\s*["']([^"']*)["']/)?.[1];
  if (origin === undefined || endpoints(config.site, origin).api !== config.api)
    throw new Error("The API address must match the frontend's food-config.js or its same-site proxy.");
  return health.paymentsEnabled === true;
}

async function connect(config, input, request = fetch) {
  const passcode = input.passcode?.trim();
  const kioskCode = input.kioskCode?.trim().toUpperCase();
  let key = input.key?.trim();
  const useCode = !!(passcode || kioskCode);
  if (useCode && (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(kioskCode || "") || !/^\d{10}$/.test(passcode || "")))
    throw new Error("Enter the kiosk ID and 10-digit passcode from Super Admin.");
  if (!useCode && !/^[a-f0-9]{64}$/i.test(key || ""))
    throw new Error("Enter the kiosk ID and passcode or an existing pairing key.");
  const response = await request(config.api + (useCode ? "/devices/pair" : "/devices/heartbeat"), {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(12000),
    headers: { "Content-Type":"application/json", ...(useCode ? {} : { "x-kiosk-key":key }) },
    body: JSON.stringify(useCode ? { kioskCode, passcode } : { issue:"Printer issue" }),
  });
  const result = await response.json().catch(() => ({}));
  if (useCode) key = result.key;
  if (!response.ok || !result.restaurantId || !/^[a-f0-9]{64}$/i.test(key || ""))
    throw new Error(response.status === 409 ? "Finish pending orders and close the old kiosk for 30 seconds before retrying." :
      "Pairing failed. Check the kiosk ID, passcode, project and server version.");
  return key;
}

function openSetup(app, profile, previous = {}) {
  const { BrowserWindow, ipcMain, safeStorage } = require("electron");
  const win = new BrowserWindow({
    width: 740, height: 880, minWidth: 480, minHeight: 540, autoHideMenuBar: true,
    backgroundColor: "#faf9f6", title: app.getName() + " setup",
    webPreferences: { preload: path.join(__dirname, "setup-preload.cjs"), sandbox: true,
      contextIsolation: true, nodeIntegration: false },
  });
  const page = path.join(__dirname, "setup.html");
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", event => event.preventDefault());
  ipcMain.handle("setup:device", async (event, action, input) => {
    if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame ||
        event.senderFrame.url !== pathToFileURL(page).href) throw new Error("Invalid setup window");
    try {
      const printers = (await win.webContents.getPrintersAsync()).map(p => p.name);
      if (action === "read") return {
        printers, site: previous.site || "https://aaryainnovtech.com/foodkiosk/", api: previous.api || "", printer: previous.printer || "",
        startup: previous.startup !== false, product: app.getName(), version: app.getVersion(),
      };
      const config = endpoints(input.site, input.api);
      const enabled = await checkServer(config);
      if (action === "check") return { enabled };
      if (action !== "save" || !printers.includes(input.printer)) throw new Error("Select an installed Windows printer.");
      if (!safeStorage.isEncryptionAvailable()) throw new Error("Windows credential protection is unavailable.");
      const key = await connect(config, input);
      const device = { ...config, key, printer: input.printer, startup: !!input.startup };
      fs.writeFileSync(profile + ".new", safeStorage.encryptString(JSON.stringify(device)));
      fs.renameSync(profile + ".new", profile);
      app.relaunch({ args: [] });
      app.quit();
      return { saved: true };
    } catch (err) {
      return { error: err.message || "Could not contact the Food server." };
    }
  });
  win.loadFile(page);
}

function loadProfile(app) {
  const { safeStorage } = require("electron");
  const profile = path.join(app.getPath("userData"), "device.bin");
  let device;
  if (fs.existsSync(profile)) {
    try { device = JSON.parse(safeStorage.decryptString(fs.readFileSync(profile))); }
    catch { openSetup(app, profile); return null; }
  } else if (!require("./package.json").pilot && process.env.KIOSK_KEY) {
    device = { site: process.env.KIOSK_UI_URL, api: process.env.KIOSK_API_URL,
      key: process.env.KIOSK_KEY, printer: process.env.KIOSK_PRINTER_NAME, startup: true };
  }
  if (!device?.key || !device.site || !device.api || !device.printer || process.argv.includes("--configure")) {
    openSetup(app, profile, device);
    return null;
  }
  return device;
}

module.exports = { endpoints, checkServer, loadProfile, connect };
