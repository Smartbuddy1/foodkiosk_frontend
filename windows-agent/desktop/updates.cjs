// Signed Windows releases use electron-builder's embedded app-update.yml.
function startUpdates(app) {
  if (!app.isPackaged || process.platform !== "win32" || require("./package.json").pilot)
    return { status: () => "Development", installWhenIdle: () => false };
  const { autoUpdater } = require("electron-updater");
  const controller = updateController(autoUpdater);
  controller.check();
  setInterval(controller.check, 60 * 60 * 1000).unref();
  return controller;
}

function updateController(updater) {
  let status = "Current";
  let installing = false;
  updater.autoInstallOnAppQuit = false;
  updater.allowDowngrade = false;
  function failed() {
    status = "Update failed";
    installing = false;
  }
  updater.on("checking-for-update", () => {
    status = "Checking";
  });
  updater.on("update-not-available", () => {
    status = "Current";
  });
  updater.on("update-available", () => {
    status = "Downloading";
  });
  updater.on("update-downloaded", () => {
    status = "Ready to install";
  });
  updater.on("error", failed);
  return {
    status: () => status,
    async check() {
      if (installing || !["Current", "Update failed"].includes(status)) return;
      status = "Checking";
      try {
        const result = await updater.checkForUpdates();
        if (result?.downloadPromise) await result.downloadPromise;
        if (status === "Checking") status = "Current";
      } catch {
        failed();
      }
    },
    installWhenIdle(now = new Date()) {
      const hour = now.getHours();
      if (installing || status !== "Ready to install" || hour < 2 || hour >= 4)
        return false;
      installing = true;
      try {
        updater.quitAndInstall(true, true);
        return true;
      } catch {
        failed();
        return false;
      }
    },
  };
}
module.exports = { startUpdates, updateController };
