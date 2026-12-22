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
// Chromium reports isPrimary=false even on a normal touch-generated click.
// Identify the original finger on pointerdown and cancel multi-finger gestures.
let finger;
capture("touchstart", event => {
  if (event.touches.length > 1) { finger = undefined; stop(event); }
});
capture("pointerdown", event => {
  if (event.pointerType === "touch") finger = event.isPrimary ? event.pointerId : undefined;
  if (!event.isPrimary || event.button !== 0) stop(event);
});
capture("pointercancel", event => { if (event.pointerId === finger) finger = undefined; });
let lastTap;
capture("click", event => {
  if (event.button !== 0 || (event.pointerType === "touch" && event.pointerId !== finger))
    return stop(event);
  finger = undefined;
  if (!(event.target instanceof Element) || editable(event.target)) return;
  const control = event.target.closest("button,a,[role=button],label") || event.target;
  const now = event.timeStamp;
  // The next page can put a different button under the same finger.
  if (lastTap && now - lastTap.time < 320 &&
      (control === lastTap.control ||
        Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 30)) {
    lastTap.time = now;
    return stop(event);
  }
  lastTap = { control, time: now, x: event.clientX, y: event.clientY };
});
window.addEventListener("DOMContentLoaded", () => {
  webFrame.insertCSS(`
    html,body { touch-action:pan-x pan-y !important; overscroll-behavior:none }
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
