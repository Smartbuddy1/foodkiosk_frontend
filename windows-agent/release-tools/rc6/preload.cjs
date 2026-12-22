const { contextBridge, ipcRenderer, webFrame } = require("electron");
// Only this kiosk window gets the touch rules. Never install system hooks.
webFrame.setVisualZoomLevelLimits(1, 1);
const editable = target => target instanceof Element &&
  (target.matches("input,textarea") || target.isContentEditable);
function stop(event) {
  event.preventDefault();
  event.stopImmediatePropagation();
}
function capture(name, handler) {
  window.addEventListener(name, handler, { capture: true, passive: false });
}
for (const name of ["contextmenu", "dragstart", "dblclick", "auxclick", "gesturestart"])
  capture(name, stop);
capture("selectstart", event => { if (!editable(event.target)) stop(event); });
capture("wheel", event => { if (event.ctrlKey || event.metaKey) stop(event); });
capture("keydown", event => {
  if (!editable(event.target) && !event.isComposing &&
      [" ", "Enter", "Backspace", "Home", "End", "PageUp", "PageDown",
        "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) stop(event);
});
// Use the browser's click for activation. A tap can arrive as a mouse click,
// or Chromium can assign a different pointerId when it synthesizes the click.
// Never delay or discard a second, independent press (quantity, repeated keys).
let multipleFingers = false;
capture("pointerdown", event => {
  if (event.pointerType === "touch") multipleFingers = !event.isPrimary;
  if (!event.isPrimary || event.button !== 0) stop(event);
});
window.addEventListener("touchstart", event => {
  multipleFingers = event.touches.length > 1;
}, { capture: true, passive: true });
capture("click", event => {
  if (event.button !== 0 || (multipleFingers &&
      (event.pointerType === "touch" || event.sourceCapabilities?.firesTouchEvents))) {
    stop(event);
  }
});
window.addEventListener("DOMContentLoaded", () => {
  webFrame.insertCSS(`
    html,body { touch-action:pan-x pan-y !important; overscroll-behavior:none }
    button, [role=button], input, select, textarea, a { touch-action:manipulation }
    * { -webkit-user-select:none !important; user-select:none !important;
        -webkit-user-drag:none !important; -webkit-touch-callout:none !important }
    input, textarea, [contenteditable=true] { -webkit-user-select:text !important; user-select:text !important }
  `);
}, { once: true });
contextBridge.exposeInMainWorld("foodDevice", {
  upiQr: true,
  idleUpdate: () => ipcRenderer.invoke("device:idle-update"),
  status: () => ipcRenderer.invoke("device:status"),
  async payment(action, data) {
    try {
      return await ipcRenderer.invoke("device:payment", action, data);
    } catch (error) {
      // Keep Electron's IPC diagnostic prefix off the customer checkout screen.
      const message = String(error.message || "").replace(
        /^Error invoking remote method 'device:payment': (?:Error: )?/,
        "",
      );
      throw new Error(
        message || "Could not verify the payment. Please try again.",
      );
    }
  },
});
