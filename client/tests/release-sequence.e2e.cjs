// Run from a built frontend checkout with FOOD_SEQUENCE pointing to the
// packed artifact. The API is local. The release verifier and launcher are real.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require(process.env.FOOD_PLAYWRIGHT || "playwright");
const rc = require("../../windows-agent/desktop/rc-protocol.cjs");
const { createRuntime } = require("../../windows-agent/desktop/rc-runtime.cjs");
const file = process.env.FOOD_SEQUENCE;
const { releases } = JSON.parse(fs.readFileSync(file, "utf8"));
const site = "http://127.0.0.1:57942/foodkiosk/";
const user = { id: 1, role: "super_admin", email: "admin@example.invalid", name: "Admin" };
const shop = { id: "shop", name: "Cafe", isActive: true, projects: [], users: [] };
const root = fs.mkdtempSync(path.join(os.tmpdir(), "food-sequence-"));
let restarts = 0;
const boot = () => createRuntime({
  root, embedded: process.env.SHIPPED_RC1 || path.resolve(__dirname, "../../windows-agent/desktop"),
  restart() { restarts++; },
});
async function run() {
  let agent = boot();
  const kiosk = {
    id: "counter", name: "Main", status: "Online", enabled: true, restaurant: shop,
    kioskCode: "CAFE-01", agentVersion: agent.version, rcHash: agent.hash,
  };
  const history = [], posts = [], errors = [];
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(6000);
    p.on("pageerror", e => errors.push(e.message));
    p.on("dialog", dialog => dialog.accept());
    await p.addInitScript(user => {
      localStorage.setItem("food-kiosk-user", JSON.stringify(user));
      localStorage.setItem("food-kiosk-token", "test");
    }, user);
    await p.route("**/*", async route => {
      const req = route.request();
      if (!req.url().startsWith(site)) return route.abort();
      const name = req.url().slice(site.length).split("?")[0];
      if (name === "api/devices/rc/publish") {
        const { ids, release } = req.postDataJSON();
        const info = rc.validate(release);
        assert.deepEqual(ids, [kiosk.id]);
        assert.equal(info.from, kiosk.agentVersion);
        assert.equal(info.baseHash, kiosk.rcHash);
        assert(!history.some(h => ["Applying","Ready","Paused","Offered"].includes(h.status)));
        assert.deepEqual(release, releases.find(r => r.from === kiosk.agentVersion));
        posts.push(release);
        history.unshift({
          id: posts.length, status: "Offered", kioskId: kiosk.id, requestedAt: new Date().toISOString(),
          version: info.version, rcRelease: { fromVersion: info.from, notes: info.notes },
        });
        return route.fulfill({ status: 204 });
      }
      const data = {
        "api/health": { ok: true, service: "food-kiosk-api" }, "api/auth/me": { user },
        "api/super-admin/restaurants": { restaurants: [shop], revenue: 0, trend: [] },
        "api/devices": { devices: [kiosk, { ...kiosk, id: "bad", rcHash: "bad" }] },
        "api/devices/updates": { history, rcEnabled: true, canPublish: false },
      };
      if (name.startsWith("api/")) return route.fulfill({ json: data[name] || {} });
      return route.fulfill({ path: path.resolve("client/dist", name.includes(".") ? name : "index.html") });
    });
    await p.goto(site + "admin#kiosk-updates");
    const choose = async () => {
      await p.locator('input[type="file"]').setInputFiles(file);
      const radio = p.locator('input[type="radio"]');
      await radio.check();
      assert.equal(await radio.count(), 1);
      await p.getByRole("button", { name: "Publish to selected kiosks" }).click();
      await p.getByText("Step 1 of", { exact: false }).waitFor();
    };
    const refresh = async () => {
      const response = p.waitForResponse(r => r.url().endsWith("/api/devices/updates"));
      await p.getByRole("button", { name: "Refresh status" }).click();
      await response;
      await p.waitForTimeout(120);
    };
    await choose();
    await p.getByText("Offered", { exact: true }).first().waitFor();
    history[0].status = "Paused";
    await refresh();
    assert.equal(posts.length, 1);
    history[0].status = "Cancelled";
    await refresh();
    await p.getByText(/Sequence stopped at/).waitFor();
    assert.equal(posts.length, 1);
    console.log("PASS incompatible build excluded, pause holds and cancel stops");
    await choose();
    for (const [index, release] of releases.entries()) {
      await p.getByText("Step " + (index + 1) + " of", { exact: false }).waitFor();
      const job = history[0];
      assert.equal(job.version, release.version);
      const poll = async (offer, expected) => {
        agent.check();
        await agent.poll(async (_, body) => {
          assert.equal(body.report?.status, expected);
          return { offer };
        });
      };
      await poll({ id: job.id, version: job.version, release });
      await poll({ id: job.id, version: job.version }, "Ready");
      job.status = "Ready";
      await refresh();
      assert.equal(posts.length, index + 2);
      job.status = "Applying";
      assert(await agent.install(async () => ({ granted: true }), async () => true));
      agent = boot();
      assert(agent.trial());
      agent.healthy();
      await poll(null, "Installed");
      assert.equal(agent.version, release.version);
      kiosk.agentVersion = agent.version;
      kiosk.rcHash = agent.hash;
      if (!index) {
        await refresh();
        assert.equal(posts.length, 2, "wait for Installed even when version changed");
      }
      job.status = "Installed";
      await refresh();
      console.log("PASS verified, booted and confirmed", agent.version);
    }
    await p.getByText("CAFE-01 installed " + agent.version + ".").waitFor();
    assert.equal(restarts, releases.length);
    assert.equal(posts.length, releases.length + 1);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
