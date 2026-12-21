const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("pairing", {
  read: () => ipcRenderer.invoke("setup:device", "read"),
  check: input => ipcRenderer.invoke("setup:device", "check", input),
  save: input => ipcRenderer.invoke("setup:device", "save", input)
});
