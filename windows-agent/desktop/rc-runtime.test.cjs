const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const rc = require("./rc-protocol.cjs");
const { createRuntime, readFiles } = require("./rc-runtime.cjs");

test("RC allowlist, version and signature are mandatory", () => {
  const files = readFiles(__dirname);
  assert.equal(rc.nextVersion(rc.baseline), "1.2.3-rc.2");
  assert.throws(() => rc.nextVersion("1.2.2-pilot"));
  assert.throws(() => rc.digest({ ...files, "../main.cjs": "unexpected" }));
  assert.throws(() => rc.digest({ ...files, "rc-runtime.cjs": "a" }));
  assert.throws(() =>
    rc.validate({
      format: rc.format,
      files,
      version: rc.nextVersion(rc.baseline),
      from: rc.baseline,
      baseHash: rc.digest(files),
      notes: "fake",
      signature: Buffer.alloc(64).toString("base64"),
    }),
  );
});

test(
  "Actual RC artifact, pause, idle recheck, restart, recovery and offline boot",
  {
    skip: process.env.TEST_RC_FILE
      ? false
      : "Set TEST_RC_FILE to a signed upgrade from RC1",
  },
  async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const release = JSON.parse(
      fs.readFileSync(process.env.TEST_RC_FILE, "utf8"),
    );
    const info = rc.validate(release);
    assert.equal(info.baseHash, rc.digest(readFiles(__dirname)));
    assert.throws(() =>
      rc.validate({
        ...release,
        files: { ...release.files, "exit.js": "edited" },
      }),
    );
    let restarts = 0,
      response,
      log = [];
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "food-rc-"));
    t.after(() => {
      assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
      assert(path.basename(root).startsWith("food-rc-"));
      fs.rmSync(root, { recursive: true, force: true });
    });
    const boot = () =>
      createRuntime({
        root,
        embedded: __dirname,
        restart: () => {
          restarts++;
        },
      });
    const offer = { id: 5, version: info.version, release };
    const post = async (route, data) => {
      log.push({ route, data });
      return response;
    };
    const poll = async (agent, job = offer) => {
      response = { offer: job };
      agent.check();
      await agent.poll(post);
      return log.at(-1).data.report?.status;
    };
    let agent = boot();
    const stage = async () => {
      await poll(agent);
      assert.equal(
        await poll(agent, { id: 5, version: info.version }),
        "Ready",
      );
      assert.equal(agent.status(), "Ready to install");
    };
    await poll(agent, { ...offer, release: { ...release, notes: "tampered" } });
    assert.equal(await poll(agent, null), "Failed");
    await stage();
    response = { granted: false };
    assert.equal(await agent.install(post, async () => true), false);
    assert.equal(restarts, 0);
    await poll(agent, null);
    await stage();
    response = { granted: true };
    assert.equal(await agent.install(post, async () => false), false);
    assert.equal(restarts, 0);
    assert.equal(await poll(agent), "Deferred");
    await poll(agent);
    response = { granted: true };
    assert(await agent.install(post, async () => true));
    agent = boot();
    assert(agent.trial());
    assert.equal(agent.version, info.version);
    t.mock.timers.tick(90001);
    assert.equal(restarts, 2);
    agent = boot();
    assert.equal(agent.version, info.from);
    assert.equal(await poll(agent, null), "Rolled back");
    await stage();
    response = { granted: true };
    assert(await agent.install(post, async () => true));
    assert(boot().trial());
    agent = boot(); // restart during trial
    assert.equal(agent.version, info.from);
    assert.equal(await poll(agent, null), "Rolled back");
    await stage();
    response = { granted: true };
    assert(await agent.install(post, async () => true));
    agent = boot();
    agent.healthy();
    assert.equal(await poll(agent, null), "Installed");
    const again = boot();
    assert.equal(again.version, info.version);
    assert.equal(again.trial(), false);
    assert.equal(
      fs.readFileSync(path.join(again.dir, "main.cjs"), "utf8"),
      release.files["main.cjs"],
    );
    fs.appendFileSync(path.join(again.dir, "main.cjs"), "tampered");
    assert.equal(boot().version, info.from);
  },
);
