const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("pairing", {
  save: ({ kioskCode, passcode }) =>
    ipcRenderer.invoke("setup:device", { kioskCode, passcode }),
});
