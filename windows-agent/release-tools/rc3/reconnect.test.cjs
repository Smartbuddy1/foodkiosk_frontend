const test = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");

test("RC3 reuses only the saved Windows pairing for this ID and local passcode", async t => {
  const desktop = path.resolve(__dirname, "../../desktop");
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "food-reconnect-"));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  fs.copyFileSync(path.join(desktop, "exit-guard.cjs"), path.join(temp, "exit-guard.cjs"));
  fs.copyFileSync(path.join(__dirname, "setup.cjs"), path.join(temp, "setup.cjs"));
  const { pairDevice, savedPairing } = require(path.join(temp, "setup.cjs"));
  const site = "https://aaryainnovtech.com/foodkiosk/";
  const input = { kioskCode: "car-123", passcode: "0123456789" };
  const key = randomBytes(32).toString("hex");
  const nextKey = randomBytes(32).toString("hex");
  let pairCount = 0, resumeCount = 0, status = 200;
  async function request(url, options) {
    assert.equal(options.redirect, "error");
    if (url === site) return new Response('<meta name="food-kiosk-mode" content="production">');
    if (url === site + "food-config.js") return new Response('window.FOOD_API_ORIGIN = "";');
    if (url === site + "api/health") return Response.json({ ok: true, service: "food-kiosk-api" });
    if (url === site + "api/devices/resume") {
      resumeCount++;
      assert.equal(options.headers["x-kiosk-key"], key);
      assert.deepEqual(JSON.parse(options.body), { kioskCode: "CAR-123" });
      return Response.json({ resumed: true, kioskCode: "CAR-123" }, { status });
    }
    assert.equal(url, site + "api/devices/pair");
    assert.equal(options.headers["x-kiosk-key"], undefined);
    assert.equal(JSON.parse(options.body).passcode, input.passcode);
    return Response.json({ key: pairCount++ ? nextKey : key, restaurantId: "shop" });
  }
  const profile = await pairDevice(input, request);
  profile.printer = "Receipt printer";
  const resume = savedPairing(profile);
  assert.equal(savedPairing({ ...profile, exitVerifier: undefined }), null);
  assert.equal(savedPairing({ ...profile, api: "https://example.invalid/api" }), null);
  assert.equal(savedPairing(null), null);
  assert.equal(await pairDevice(input, request, resume), profile);
  assert.equal(resumeCount, 1);
  await assert.rejects(pairDevice({ ...input, passcode: "1234567890" }, request, resume), /Incorrect/);
  status = 500;
  await assert.rejects(pairDevice(input, request, resume), /confirm this saved pairing/);
  status = 429;
  await assert.rejects(pairDevice(input, request, resume), /Too many/);
  assert.equal(pairCount, 1);
  status = 403;
  assert.equal((await pairDevice(input, request, resume)).key, nextKey);
  assert.equal(pairCount, 2);
});
