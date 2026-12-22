// npm run build, then run this file with Node, Playwright and windows-agent's Electron.
// This starts a hidden sandboxed renderer with the real touch preload. All I/O is mocked.
const path = require("node:path");
const assert = require("node:assert/strict");
const site = "http://127.0.0.1:57941/foodkiosk/";
const qrImage = "https://rzp.io/i/fixture";
if (process.type === "browser") {
  const { app, BrowserWindow, ipcMain } = require("electron");
  app.setPath("userData", require("node:fs").mkdtempSync(path.join(app.getPath("temp"), "food-touch-")));
  app.whenReady().then(() => {
    global.orders = [];
    ipcMain.handle("device:status", () => ({ restaurantId: "fixture", kioskId: "counter", issue: null }));
    ipcMain.handle("device:idle-update", () => false);
    ipcMain.handle("device:payment", async (_, action, input) => {
      if (action === "quote") {
        if (!global.allowQuote) await new Promise(resolve => { global.releaseQuote = resolve; });
        return { subtotal: 100, total: 100, tax: 0, discount: 0, packagingCharge: 0 };
      }
      if (action === "create") {
        global.orders.push(input);
        return { id: "qr_A123", imageUrl: qrImage, amount: 10000, expiresAt: Date.now() + 180000 };
      }
      if (action === "qr-cancel") return { status: "closed" };
      if (action === "qr-status" && global.paid)
        return { status: "paid", order: { tokenNumber: 42, total: 100, items: [
          { quantity: 1, unitPrice: 100, name: "Coffee", id: 1 },
        ] } };
      return { status: "pending" };
    });
    global.testWindow = new BrowserWindow({
      show: false, width: 1080, height: 1920,
      webPreferences: {
        sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false,
        preload: process.env.TOUCH_PRELOAD || path.resolve(__dirname, "../../windows-agent/release-tools/rc7/preload.cjs"),
      },
    });
    global.testWindow.loadURL("about:blank");
  });
} else {
  run().catch(error => { console.error(error); process.exitCode = 1; });
}

async function run() {
  const { _electron } = require(process.env.FOOD_PLAYWRIGHT || "playwright");
  const { fallbackItems, fallbackCategories: categories } = require(path.resolve("client/src/data/fallbackMenu.ts"));
  const items = Array.from({ length: 18 }, (_, i) => ({
    ...fallbackItems[0], name: i ? "Food " + i : "Coffee", id: i + 1,
    categoryId: i > 8 ? 2 : 1, price: 100, isAvailable: i !== 1,
    description: "", imageUrl: site + "sample.svg",
  }));
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({
    executablePath: process.env.FOOD_ELECTRON || require("../../windows-agent/node_modules/electron"),
    args: [__filename], env, timeout: 120000,
  });
  try {
    const p = await app.firstWindow();
    const errors = [];
    p.setDefaultTimeout(6000);
    p.on("pageerror", e => errors.push(e.message));
    await p.route("**/*", route => {
      const url = route.request().url();
      if (url === qrImage || url === site + "sample.svg")
        return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="100"/>' });
      if (!url.startsWith(site)) return route.abort();
      const name = url.slice(site.length).split("?")[0];
      if (name.startsWith("api/menu/")) return route.fulfill({ json: { categories, items } });
      if (name.startsWith("api/")) return route.abort();
      return route.fulfill({ path: path.resolve("client/dist", name || "index.html") });
    });
    const cdp = await p.context().newCDPSession(p);
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    const size = (width, height) => cdp.send("Emulation.setDeviceMetricsOverride",
      { width, height, mobile: false, deviceScaleFactor: 1 });
    const send = (type, touchPoints = []) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    const press = async point => {
      await send("touchStart", [point]);
      await send("touchEnd");
    };
    const center = async selector => {
      const el = typeof selector === "string" ? p.locator(selector).first() : selector;
      await el.waitFor();
      return el.evaluate(target => {
        target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
        const box = target.getBoundingClientRect();
        return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2), id: 3 };
      });
    };
    const tap = async (selector, count = 1) => {
      const point = await center(selector);
      for (let i = 0; i < count; i++) await press(point);
    };
    const check = selector => p.locator(selector).first().waitFor();
    const absent = selector => p.locator(selector).first().waitFor({ state: "hidden" });
    const cart = ".menu-cart-summary";
    const confirm = ".detail-actions .kiosk-action";
    const photo = ".kiosk-product-photo";
    const inc = '[aria-label="Increase quantity"]', dec = '[aria-label="Decrease quantity"]';
    await size(1080, 1920);
    await p.goto(site);
    await check(".kiosk-welcome button:enabled");
    assert(await p.evaluate(() => !!window.foodDevice));
    await send("touchStart", [{ x: 120, y: 200, id: 7 }]);
    await send("touchMove", [{ x: 133, y: 209, id: 7 }]);
    await send("touchEnd");
    await tap(".kiosk-choice > button");
    await tap(".kiosk-welcome button:enabled");
    await tap(".kiosk-choice button[lang=en]");
    await tap(".kiosk-choice > button");
    await tap(".kiosk-choice button[lang=en]");
    await tap(".kiosk-choice .grid button");
    await tap(".menu-back");
    await tap(".kiosk-choice .grid button");
    await check(photo);
    console.log("PASS single-tap navigation and back");

    const start = await center(photo);
    await send("touchStart", [start, { ...start, id: 4, x: start.x + 75 }]);
    await send("touchEnd");
    await absent(".kiosk-detail");
    await send("touchStart", [start]);
    for (let i = 1; i <= 5; i++)
      await send("touchMove", [{ ...start, y: start.y - i * 50 }]);
    await send("touchEnd");
    await p.waitForFunction(() => document.querySelector(".kiosk-products").parentElement.scrollTop > 0);
    await absent(".kiosk-detail");
    await p.evaluate(() => { document.querySelector(".kiosk-products").parentElement.scrollTop = 0; });
    await tap(p.locator(photo).nth(1));
    await absent(".kiosk-detail");
    await tap(photo);
    await check(".kiosk-detail");
    await tap(".detail-buttons button");
    await tap(".menu-categories button:nth-child(3)");
    await p.waitForFunction(() => document.querySelectorAll(".kiosk-products article").length === 9);
    await tap(".menu-categories button");
    await tap(".menu-search input");
    await tap(p.getByRole("button", { name: "F", exact: true }), 4);
    assert.equal(await p.locator(".menu-search input").inputValue(), "ffff");
    await tap('.menu-key-row [aria-label="Backspace"]', 4);
    assert.equal(await p.locator(".menu-search input").inputValue(), "");
    await tap(".menu-key-actions button:last-child");
    await absent(".menu-search-keys");
    console.log("PASS scrolling, multi-touch, sold out, categories and repeated search keys");

    await tap(".kiosk-products h2");
    await tap(".detail-sizes button:nth-child(2)");
    await tap(".detail-sizes button:first-child");
    await tap(p.getByText("Extra Patty", { exact: true }), 2);
    await tap(".kiosk-detail " + inc, 5);
    assert.equal(await p.locator(".kiosk-quantity span").innerText(), "6");
    await tap(".kiosk-detail " + dec, 5);
    assert.equal(await p.locator(".kiosk-quantity span").innerText(), "1");
    await tap(confirm);
    await tap(cart);
    await tap(".kiosk-cart " + inc, 3);
    assert.equal(await p.locator(".cart-items .kiosk-quantity span").innerText(), "4");
    await tap(".cart-remove");
    await absent(cart);
    await tap(".kiosk-products article button");
    await tap(confirm);
    await tap(cart);
    await tap(".kiosk-cart aside > div:first-child button");
    await tap(".menu-checkout");
    await tap(".kiosk-review header button");
    await tap(cart);
    await tap(".kiosk-cart .kiosk-action");
    console.log("PASS product options, rapid quantity, add/remove, summary and order review");

    const pay = ".kiosk-review .kiosk-action";
    await check(pay + '[aria-busy="true"]:disabled');
    await tap(pay);
    assert.equal(await app.evaluate(() => global.orders.length), 0);
    await app.evaluate(() => { global.allowQuote = true; global.releaseQuote?.(); });
    await check(pay + ":enabled");
    await tap(pay, 2);
    await check(".upi-frame img");
    assert.equal(await app.evaluate(() => global.orders.length), 1);
    await tap(p.getByText("Cancel payment", { exact: true }));
    await check(pay + ":enabled");
    await tap(pay);
    await check(".upi-frame img");
    await app.evaluate(() => { global.paid = true; });
    await tap(".kiosk-receipt .kiosk-action");
    await check(".kiosk-welcome button:enabled");
    assert.equal(await app.evaluate(() => global.orders.length), 2);
    console.log("PASS pending price check, one creation per payment, cancel, receipt and Home");
    for (const [width, height] of [[720, 1280], [540, 960], [1366, 768]]) {
      await size(width, height);
      await p.reload();
      await tap(".kiosk-welcome button:enabled");
      await tap(".kiosk-choice button[lang=en]");
      await tap(".kiosk-choice .grid button:nth-child(2)");
      await tap(photo);
      await tap(confirm);
      await tap(cart);
      await tap(".kiosk-cart .kiosk-action");
      await check(pay + ":enabled");
      console.log("PASS takeaway touch to checkout", width, height);
    }
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
}
