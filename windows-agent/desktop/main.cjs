const { app, BrowserWindow, ipcMain } = require("electron");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const fs = require("node:fs");
const path = require("node:path");
async function start({ build, startUpdates, rc }) {
  const { paymentGuard } = require("./exit-guard.cjs");
  const payments = paymentGuard();
  const run = promisify(execFile);
  const { receiptPrinter, isReady } = require("./printer.cjs");
  let ui, api, printer, key, autoPrinter;
  let state = { issue: "Checking kiosk", restaurantId: "" };
  let kiosk;
  let updater;
  let refreshRequested = false;
  const agentVersion = rc?.version || build.version;
  let printInProgress = false;
  async function post(route, data) {
    const response = await fetch(api + route, {
      method: "POST",
      redirect: "error",
      headers: { "x-kiosk-key": key || "", "Content-Type": "application/json" },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok)
      throw new Error((await response.json()).message || "Server unavailable");
    return response.status === 204 ? null : response.json();
  }
  async function printerReady() {
    if (!printer && !autoPrinter) return false;
    const { stdout } = await run(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "[Console]::OutputEncoding=[Text.Encoding]::UTF8; " +
          "$queues=@(Get-CimInstance Win32_Printer -ErrorAction Stop | Select-Object Name,DriverName,PortName,Default,WorkOffline,PrinterStatus,DetectedErrorState); " +
          "ConvertTo-Json -InputObject $queues -Compress",
      ],
      { windowsHide: true, timeout: 5000 },
    );
    const selected = receiptPrinter(
      JSON.parse(stdout.replace(/^\uFEFF/, "")),
      printer,
    );
    if (!isReady(selected)) return false;
    // Keep the same destination across payment, print and retries in this session.
    printer = selected.Name;
    return true;
  }
  function receiptText(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }
  async function print(ticket) {
    const receipt = new BrowserWindow({
      show: false,
      webPreferences: { sandbox: true },
    });
    try {
      await receipt.loadURL(
        "data:text/html;charset=utf-8," +
          encodeURIComponent(
            "<style>@page{margin:2mm}body{text-align:center;font:18px sans-serif}h1{font-size:52px;margin:5mm}</style>" +
              receiptText(ticket.shopName || "Food Kiosk") +
              "<br>" +
              receiptText(ticket.kioskName) +
              "<h1>#" +
              Number(ticket.tokenNumber) +
              "</h1>Order " +
              Number(ticket.id) +
              "<p>Paid INR " +
              Number(ticket.total).toFixed(2) +
              "</p>",
          ),
      );
      await new Promise((resolve, reject) =>
        receipt.webContents.print(
          {
            silent: true,
            deviceName: printer,
            usePrinterDefaultPageSize: true,
          },
          (ok, reason) => (ok ? resolve() : reject(new Error(reason))),
        ),
      );
    } finally {
      receipt.destroy();
    }
  }
  async function tick() {
    try {
      if (!key) throw new Error("Pair this kiosk in Super Admin");
      const [ready, online] = await Promise.all([
        printerReady().catch(() => false),
        fetch(api + "/health", {
          method: "HEAD",
          signal: AbortSignal.timeout(4000),
        })
          .then((r) => r.ok)
          .catch(() => false),
      ]);
      const issue = !online
        ? "Internet offline"
        : !ready
          ? "Printer issue"
          : null;
      const {
        restaurantId,
        kioskId,
        shopName,
        kioskName,
        ticket,
        checkForUpdate,
      } = await post("/devices/heartbeat", {
        issue,
        agentVersion,
        updateStatus: updater.status(),
      });
      state = { restaurantId, kioskId, issue };
      if (rc && !ticket) void rc.poll(post).catch(() => {}); // Release checks never take checkout offline.
      if (checkForUpdate) {
        refreshRequested = true;
        void updater.check?.();
      }
      if (ticket) {
        printInProgress = true;
        const journal = path.join(
          app.getPath("userData"),
          "printed-" + ticket.id,
        );
        if (!fs.existsSync(journal)) {
          try {
            await print({ ...ticket, shopName, kioskName });
          } catch (error) {
            state.issue = "Printer issue";
            await post("/devices/heartbeat", { issue: state.issue });
            throw error;
          }
          fs.writeFileSync(journal, "submitted");
        }
        await post("/devices/printed/" + ticket.id, {});
        fs.unlinkSync(journal);
      }
    } catch (error) {
      state = {
        ...state,
        issue:
          state.issue === "Printer issue"
            ? state.issue
            : key
              ? "Kiosk offline"
              : "Kiosk pairing required",
      };
    }
    printInProgress = false;
    setTimeout(tick, 4000);
  }
  await app.whenReady().then(async () => {
    const device = app.isPackaged
      ? require("./setup.cjs").loadProfile(app)
      : {
          site: process.env.KIOSK_UI_URL || "http://localhost:5173",
          api: process.env.KIOSK_API_URL || "http://localhost:4000/api",
          printer: process.env.KIOSK_PRINTER_NAME,
          key: process.env.KIOSK_KEY,
        };
    if (!device) return;
    ui = new URL(device.site);
    api = device.api.replace(/\/+$/, "");
    printer = device.printer;
    autoPrinter = device.autoPrinter === true;
    key = device.key;
    if (app.isPackaged) {
      if (ui.protocol !== "https:" || new URL(api).protocol !== "https:") {
        require("electron").dialog.showErrorBox(
          "Food kiosk setup required",
          "Use HTTPS for the kiosk website and Food API.",
        );
        app.quit();
        return;
      }
      app.setLoginItemSettings({
        openAtLogin: device.startup,
        ...(build.pilot ? { name: "Food Kiosk Pilot" } : {}),
      });
    }
    updater = rc || startUpdates(app);
    kiosk = new BrowserWindow({
      width: 1080,
      height: 1920,
      kiosk: app.isPackaged || !process.argv.includes("--windowed"),
      minimizable: !app.isPackaged,
      maximizable: !app.isPackaged,
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        devTools: !app.isPackaged,
      },
    });
    const operatorActive = app.isPackaged
      ? require("./operator.cjs").protectKiosk(
          { app, BrowserWindow, ipcMain },
          kiosk,
          device.exitVerifier,
          () => printInProgress || payments.busy(),
        )
      : () => false;
    const uiDirectory = ui.pathname.replace(/\/$/, "");
    function isKioskPage(address) {
      const page = new URL(address);
      return (
        page.origin === ui.origin &&
        [uiDirectory, uiDirectory + "/", uiDirectory + "/index.html"].includes(
          page.pathname,
        )
      );
    }
    kiosk.webContents.on("will-navigate", (event, url) => {
      if (!isKioskPage(url)) event.preventDefault();
    });
    kiosk.webContents.on("will-redirect", (event, url) => {
      if (!isKioskPage(url)) event.preventDefault();
    });
    kiosk.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    function trusted(event) {
      if (
        event.sender !== kiosk.webContents ||
        event.senderFrame !== kiosk.webContents.mainFrame ||
        !isKioskPage(event.senderFrame.url)
      )
        throw new Error("Unknown kiosk window");
    }
    const safeToRestart = () =>
      !printInProgress &&
      !payments.busy() &&
      !operatorActive() &&
      !!state.restaurantId &&
      !state.issue &&
      !kiosk.isDestroyed();
    ipcMain.handle("device:idle-update", async (event) => {
      trusted(event);
      if (
        printInProgress ||
        payments.busy() ||
        operatorActive() ||
        !state.restaurantId
      )
        return false;
      if (safeToRestart()) {
        if (rc) {
          await rc.install(post, async () => {
            const welcome = await kiosk.webContents.executeJavaScript(
              "Boolean(document.querySelector('.kiosk-welcome'))",
            );
            return welcome && safeToRestart();
          });
        } else updater.installWhenIdle();
      }
      const requested = refreshRequested;
      refreshRequested = false;
      return requested;
    });
    ipcMain.handle("device:status", (event) => {
      trusted(event);
      if (rc && state.restaurantId && state.issue !== "Kiosk offline")
        rc.healthy();
      return state;
    });
    ipcMain.handle("device:payment", async (event, action, data) => {
      trusted(event);
      if (
        !["create", "verify", "quote", "qr-status", "qr-cancel"].includes(
          action,
        )
      )
        throw new Error("Unknown payment operation");
      return payments.run(action, data, async () => {
        if (action === "create") {
          if (rc?.trial()) throw new Error("Waiting for kiosk startup.");
          if (operatorActive())
            throw new Error("Close the staff window to start a payment.");
          if (state.issue || !(await printerReady()))
            throw new Error(state.issue || "Printer issue");
          if (
            !(
              await fetch(api + "/health", {
                method: "HEAD",
                signal: AbortSignal.timeout(4000),
              })
            ).ok
          )
            throw new Error("Internet offline");
        }
        return post("/payments/" + action, data);
      });
    });
    tick();
    const load = () =>
      kiosk.loadURL(ui.href).catch(async () => {
        await kiosk.loadURL(
          "data:text/html," +
            encodeURIComponent(
              "<meta name=viewport content='width=device-width'><body style='font:32px system-ui;display:grid;place-content:center;height:90vh;text-align:center'><h1>Food Kiosk</h1><p>Kiosk offline. Reconnecting?</p>",
            ),
        );
        setTimeout(load, 3000);
      });
    load();
  });
  app.on("window-all-closed", () => app.quit());
}
module.exports = { start };
