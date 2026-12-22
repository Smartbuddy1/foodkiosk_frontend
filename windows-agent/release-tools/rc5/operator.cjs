const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { exitAttempts, shortcut } = require("./exit-guard.cjs");

// Local window controls for enrolled kiosks. Windows Keyboard Filter handles
// secure attention and shell shortcuts on supported, dedicated Mini PCs.
function protectKiosk({ app, BrowserWindow, ipcMain }, kiosk, record, busy) {
  const check = exitAttempts(record);
  const url = pathToFileURL(path.join(__dirname, "exit.html")).href;
  let dialog, quitting = false;
  function openExit() {
    if (quitting) return;
    if (dialog) return dialog.focus();
    const win = new BrowserWindow({
      parent: kiosk, modal: true, alwaysOnTop: true, frame: false, show: false, skipTaskbar: true,
      width: 448, height: 620, resizable: false, minimizable: false, maximizable: false,
      backgroundColor: "#faf9f6", title: "Food Kiosk staff exit",
      webPreferences: {
        preload: path.join(__dirname, "exit-preload.cjs"),
        contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: false,
      },
    });
    dialog = win;
    win.removeMenu();
    win.on("system-context-menu", event => event.preventDefault());
    win.webContents.setIgnoreMenuShortcuts(true);
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", event => event.preventDefault());
    win.webContents.on("context-menu", event => event.preventDefault());
    win.webContents.on("before-input-event", (event, input) => {
      if (input.key !== "Escape" && shortcut(input) !== "allow") event.preventDefault();
    });
    win.once("ready-to-show", () => { if (dialog === win) win.show(); });
    win.once("closed", () => {
      if (dialog === win) dialog = undefined;
      if (!quitting && !kiosk.isDestroyed()) kiosk.focus();
    });
    win.loadURL(url).catch(() => { if (!win.isDestroyed()) win.close(); });
  }
  ipcMain.handle("operator:exit", async (event, code) => {
    const win = dialog;
    if (!win || event.sender !== win.webContents ||
        event.senderFrame !== win.webContents.mainFrame || event.senderFrame.url !== url)
      throw new Error("Unknown operator window");
    if (code === null) { win.close(); return null; }
    const wait = "Finish payment and printing first.";
    if (busy()) return wait;
    const error = await check(code);
    if (error || dialog !== win || win.isDestroyed()) return error || "Request expired.";
    if (busy()) return wait;
    quitting = true;
    app.quit();
    return null;
  });
  kiosk.removeMenu();
  kiosk.setSkipTaskbar(true);
  kiosk.setAlwaysOnTop(true);
  kiosk.setResizable(false);
  kiosk.setMovable(false);
  kiosk.on("system-context-menu", event => event.preventDefault());
  kiosk.on("app-command", event => event.preventDefault());
  // Restore only our own window on a state change. Do not steal focus from
  // Windows security prompts, the touch keyboard or the modal staff keypad.
  function restoreWindow() {
    if (quitting || kiosk.isDestroyed()) return;
    if (kiosk.isMinimized()) kiosk.restore();
    if (!kiosk.isKiosk()) kiosk.setKiosk(true);
    if (!kiosk.isFullScreen()) kiosk.setFullScreen(true);
    if (dialog && !dialog.isDestroyed() && dialog.isVisible()) dialog.focus();
  }
  kiosk.on("minimize", restoreWindow);
  kiosk.on("leave-full-screen", restoreWindow);
  kiosk.on("restore", restoreWindow);
  kiosk.setMenuBarVisibility(false);
  kiosk.webContents.setIgnoreMenuShortcuts(true);
  kiosk.webContents.on("before-input-event", (event, input) => {
    const action = shortcut(input);
    if (action !== "allow") event.preventDefault();
    if (action === "exit") openExit();
  });
  kiosk.webContents.on("context-menu", event => event.preventDefault());
  kiosk.webContents.on("zoom-changed", event => event.preventDefault());
  kiosk.on("close", event => { if (!quitting) event.preventDefault(); });
  kiosk.on("session-end", () => { quitting = true; });
  // A quit request is not proof that the operator authenticated. Signed RC
  // restarts use the pinned launcher app.exit path after its idle checks.
  app.on("before-quit", event => {
    if (!quitting && !kiosk.isDestroyed()) event.preventDefault();
  });
  return () => !!dialog || quitting;
}
module.exports = { protectKiosk };
