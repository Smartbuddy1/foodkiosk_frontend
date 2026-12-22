const { contextBridge, ipcRenderer, webFrame } = require("electron");
webFrame.setVisualZoomLevelLimits(1, 1);
contextBridge.exposeInMainWorld("operator", {
  exit: code => ipcRenderer.invoke("operator:exit", code),
});
