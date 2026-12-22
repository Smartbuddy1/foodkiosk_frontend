// This launcher, pinned release key, dependencies and Electron stay in the installer.
const { app } = require("electron");
const path = require("node:path");
const build = require("./package.json");
const { startUpdates } = require("./updates.cjs");
if (!app.requestSingleInstanceLock()) app.quit();
else {
  require("dotenv").config({
    path: app.isPackaged
      ? path.join(app.getPath("userData"), "kiosk.env")
      : path.join(__dirname, "../.env"),
  });
  const rc =
    app.isPackaged && build.pilot
      ? require("./rc-runtime.cjs").createRuntime({
          root: path.join(app.getPath("userData"), "food-rc-v1"),
          embedded: __dirname,
          restart() {
            app.relaunch({ args: [] });
            app.exit(0);
          },
        })
      : undefined;
  function fail(error) {
    if (!rc?.failedStart()) throw error;
  }
  try {
    const { start } = require(path.join(rc?.dir || __dirname, "main.cjs"));
    start({ build, startUpdates, rc }).catch(fail);
  } catch (error) {
    fail(error);
  }
}
