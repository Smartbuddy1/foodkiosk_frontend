const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { makeExitVerifier, validVerifier } = require("./exit-guard.cjs");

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

const deployedSite = "https://aaryainnovtech.com/foodkiosk/";

async function connect(config, input, request = fetch) {
  const passcode = input?.passcode?.trim();
  const kioskCode = input?.kioskCode?.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(kioskCode || "") || !/^\d{10}$/.test(passcode || ""))
    throw new Error("Enter the kiosk ID and 10-digit one-time passcode from Super Admin.");
  const response = await request(config.api + "/devices/pair", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(12000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kioskCode, passcode }),
  });
  const result = await response.json().catch(() => ({}));
  if (response.status === 409)
    throw new Error("Finish pending orders and close the old kiosk for 30 seconds before retrying.");
  if (response.status === 429)
    throw new Error("Too many attempts. Please wait before connecting again.");
  if (!response.ok || !result?.restaurantId || !/^[a-f0-9]{64}$/i.test(result.key || ""))
    throw new Error("Pairing failed. Check the kiosk ID and passcode. Ask Super Admin for a fresh code if it expired.");
  return result.key;
}

// Only the installed application decides where a one-time passcode can be sent.
async function pairDevice(input, request = fetch) {
  const config = endpoints(deployedSite, "");
  await checkServer(config, request);
  const key = await connect(config, input, request);
  const exitVerifier = await makeExitVerifier(input.passcode.trim());
  return { ...config, key, autoPrinter: true, startup: true, exitVerifier };
}

function openSetup(app, profile, upgrade = false) {
  const { BrowserWindow, ipcMain, safeStorage } = require("electron");
  const win = new BrowserWindow({
    width: 580, height: 710, minWidth: 380, minHeight: 490, autoHideMenuBar: true,
    backgroundColor: "#faf9f6", title: app.getName() + " setup",
    webPreferences: { preload: path.join(__dirname, "setup-preload.cjs"), sandbox: true,
      contextIsolation: true, nodeIntegration: false },
  });
  const page = path.join(__dirname, "setup.html");
  const pageUrl = pathToFileURL(page).href + (upgrade ? "?upgrade" : "");
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", event => event.preventDefault());
  let connecting = false;
  ipcMain.handle("setup:device", async (event, input) => {
    if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame ||
        event.senderFrame.url !== pageUrl) throw new Error("Invalid setup window");
    if (connecting) return { error: "Already connecting." };
    connecting = true;
    try {
      if (!safeStorage.isEncryptionAvailable())
        throw new Error("Windows credential protection is unavailable.");
      const device = await pairDevice(input);
      try {
        fs.writeFileSync(profile + ".new", safeStorage.encryptString(JSON.stringify(device)));
        fs.renameSync(profile + ".new", profile);
      } catch {
        throw new Error("Could not save the kiosk profile. Check disk access and request a new passcode from Super Admin.");
      }
      app.relaunch({ args: [] });
      app.quit();
      return { saved: true };
    } catch (err) {
      connecting = false;
      return { error: err.message === "fetch failed" || err.name === "TimeoutError"
        ? "Could not reach Food Kiosk. Check your internet connection and try again."
        : err.message || "Could not contact the Food server." };
    }
  });
  win.loadURL(pageUrl);
}

function loadProfile(app) {
  const { safeStorage } = require("electron");
  const profile = path.join(app.getPath("userData"), "device.bin");
  let device;
  if (fs.existsSync(profile)) {
    try { device = JSON.parse(safeStorage.decryptString(fs.readFileSync(profile))); }
    catch { openSetup(app, profile); return null; }
  }
  // Older profiles cannot authenticate a code. Never let a customer claim
  // an already paired device by simply choosing a new PIN at the screen.
  if (device?.key && !validVerifier(device.exitVerifier)) {
    openSetup(app, profile, true);
    return null;
  }
  if (!device?.key || !device.site || !device.api || (!device.printer && !device.autoPrinter) || process.argv.includes("--configure")) {
    openSetup(app, profile);
    return null;
  }
  return device;
}

module.exports = { endpoints, checkServer, loadProfile, connect, pairDevice };
