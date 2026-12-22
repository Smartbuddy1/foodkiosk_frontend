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
let handledStart = false;
capture("pointerdown", event => {
  handledStart = false;
  if (event.pointerType === "touch") multipleFingers = !event.isPrimary;
  if (!event.isPrimary || event.button !== 0) stop(event);
});
window.addEventListener("touchstart", event => {
  multipleFingers = event.touches.length > 1;
}, { capture: true, passive: true });
capture("click", event => {
  if (event.button !== 0 || ((multipleFingers || handledStart) &&
      (event.pointerType === "touch" || event.sourceCapabilities?.firesTouchEvents))) {
    stop(event);
  }
});
// Handle the welcome screen and idle slideshow on the same touch release.
// Cancel Chromium's compatibility click before changing screens, so it cannot
// select a language underneath. Leave scrolling, forms and payment to Chromium.
const startSurface = '.kiosk-welcome,main.kiosk > button[aria-label="Tap to Order"]';
let startTap;
function cancelStart() {
  startTap?.surface.removeAttribute("data-pressing");
  startTap = undefined;
}
window.addEventListener("touchstart", event => {
  cancelStart();
  handledStart = false;
  if (event.touches.length !== 1 || !(event.target instanceof Element)) return;
  const surface = event.target.closest(startSurface);
  if (!surface) return;
  const button = surface.matches("button") ? surface : surface.querySelector("button");
  if (!button || button.disabled) return;
  const point = event.touches[0];
  startTap = { surface, button, id: point.identifier, x: point.clientX, y: point.clientY };
  surface.setAttribute("data-pressing", "");
}, { capture: true, passive: true });
function sameTap(point) {
  return startTap && point && point.identifier === startTap.id &&
    Math.hypot(point.clientX - startTap.x, point.clientY - startTap.y) <= 24;
}
window.addEventListener("touchmove", event => {
  if (startTap && !sameTap(event.touches[0])) cancelStart();
}, { capture: true, passive: true });
window.addEventListener("touchcancel", cancelStart, { capture: true, passive: true });
window.addEventListener("blur", cancelStart);
capture("touchend", event => {
  const tap = startTap;
  if (!tap) return;
  const accepted = !multipleFingers && !event.touches.length && sameTap(event.changedTouches[0]);
  cancelStart();
  // Slight movement can make touchend non-cancelable even though Chromium
  // also drops the native click. Handle it here, allowing the next real press.
  handledStart = true;
  if (event.cancelable) event.preventDefault();
  if (accepted && tap.button.isConnected && !tap.button.disabled) tap.button.click();
});
window.addEventListener("DOMContentLoaded", () => {
  webFrame.insertCSS(`
    .kiosk-welcome, main.kiosk > button[aria-label="Tap to Order"] { touch-action:none }
    .kiosk-welcome > div { position:static; z-index:1 }
    .kiosk-welcome button:enabled::after { content:""; position:absolute; inset:0 }
    .kiosk-welcome[data-pressing] button { background-color:#ffd45c }
    main.kiosk > button[aria-label="Tap to Order"] > :is(img,video) { pointer-events:none }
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
