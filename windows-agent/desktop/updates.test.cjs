const { EventEmitter } = require("node:events");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { updateController, startUpdates } = require("./updates.cjs");
test("Development skips updates. Signed release controller retries a failed download and installs once during idle hours", async () => {
  assert.equal(startUpdates({ isPackaged: false }).installWhenIdle(), false);
  const api = new EventEmitter();
  let installs = 0;
  api.quitAndInstall = (silent, restart) => {
    assert.ok(silent && restart);
    installs++;
  };
  const c = updateController(api);
  assert.equal(api.autoInstallOnAppQuit, false);
  assert.equal(api.allowDowngrade, false);
  api.checkForUpdates = async () => ({
    downloadPromise: Promise.reject(Error("offline")),
  });
  await c.check();
  assert.equal(c.status(), "Update failed");
  api.checkForUpdates = async () => {
    api.emit("update-available");
  };
  await c.check();
  const at = (h) => new Date(2026, 5, 1, h, 0, 0);
  assert.equal(c.installWhenIdle(at(2)), false);
  api.emit("update-downloaded");
  assert.equal(c.installWhenIdle(at(1)), false);
  assert.equal(c.installWhenIdle(at(4)), false);
  assert.equal(c.installWhenIdle(at(2)), true);
  assert.equal(c.installWhenIdle(at(3)), false);
  assert.equal(installs, 1);
});
