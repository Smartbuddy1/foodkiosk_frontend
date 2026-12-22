const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { makeExitVerifier, validVerifier, exitAttempts } = require("./exit-guard.cjs");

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

function credentials(input) {
  const passcode = input?.passcode?.trim();
  const kioskCode = input?.kioskCode?.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(kioskCode || "") || !/^\d{10}$/.test(passcode || ""))
    throw new Error("Enter the kiosk ID and 10-digit passcode from Super Admin.");
  return { kioskCode, passcode };
}
async function connect(config, input, request = fetch) {
  const { kioskCode, passcode } = credentials(input);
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
  if (response.status === 403)
    throw new Error("Check the ID and passcode. For a used or expired code, open Super Admin > Kiosks > Service > Reconnect Mini PC. Renew setup and try again.");
  if (!response.ok || !result?.restaurantId || !/^[a-f0-9]{64}$/i.test(result.key || ""))
    throw new Error("The Food API could not confirm pairing. Check the backend and try again.");
  return result.key;
}

// Capture only the protected profile read by the main process, never renderer input.
// Keep the same local attempt counter for the lifetime of the setup window.
function savedPairing(device) {
  const config = endpoints(deployedSite, "");
  if (!device || device.site !== config.site || device.api !== config.api ||
      !/^[a-f0-9]{64}$/i.test(device.key || "") || !validVerifier(device.exitVerifier) ||
      (!device.autoPrinter && !device.printer)) return null;
  const check = exitAttempts(device.exitVerifier);
  return async ({ kioskCode, passcode }, request) => {
    const response = await request(config.api + "/devices/resume", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(12000),
      headers: { "Content-Type": "application/json", "x-kiosk-key": device.key },
      body: JSON.stringify({ kioskCode }),
    });
    // A reset in Super Admin revokes the previous key. Use fresh pairing then.
    if ([401, 403, 404].includes(response.status)) return null;
    if (response.status === 429) throw new Error("Too many attempts. Wait before retrying.");
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.resumed !== true || result.kioskCode !== kioskCode)
      throw new Error("Could not confirm this saved pairing. Check the Food API and try again.");
    const error = await check(passcode);
    if (error) throw new Error(error);
    return device;
  };
}

async function pairDevice(input, request = fetch, resume = null) {
  const config = endpoints(deployedSite, "");
  const entry = credentials(input);
  await checkServer(config, request);
  const saved = resume && await resume(entry, request);
  if (saved) return saved;
  const exitVerifier = await makeExitVerifier(entry.passcode);
  const key = await connect(config, entry, request);
  return { ...config, key, autoPrinter: true, startup: true, exitVerifier };
}

function openSetup(app, profile, previous) {
  const { BrowserWindow, ipcMain, safeStorage } = require("electron");
  const resume = savedPairing(previous);
  const win = new BrowserWindow({
    width: 580, height: 710, minWidth: 380, minHeight: 490, autoHideMenuBar: true,
    backgroundColor: "#faf9f6", title: app.getName() + " setup",
    webPreferences: { preload: path.join(__dirname, "setup-preload.cjs"), sandbox: true,
      contextIsolation: true, nodeIntegration: false },
  });
  const page = path.join(__dirname, "setup.html");
  const pageUrl = pathToFileURL(page).href + (resume ? "?resume" : previous?.key ? "?upgrade" : "");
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
      const device = await pairDevice(input, fetch, resume);
      if (device !== previous) {
        try {
          fs.writeFileSync(profile + ".new", safeStorage.encryptString(JSON.stringify(device)));
          fs.renameSync(profile + ".new", profile);
        } catch {
          throw new Error("Could not save the kiosk profile. Check disk access and renew setup in Super Admin.");
        }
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
    openSetup(app, profile, device);
    return null;
  }
  if (!device?.key || !device.site || !device.api || (!device.printer && !device.autoPrinter) || process.argv.includes("--configure")) {
    openSetup(app, profile, device);
    return null;
  }
  return device;
}

module.exports = { endpoints, checkServer, loadProfile, connect, pairDevice, savedPairing };
