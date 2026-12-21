const { contextBridge, ipcRenderer } = require("electron");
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
