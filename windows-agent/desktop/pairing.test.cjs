const test = require("node:test");
const assert = require("node:assert/strict");
const { endpoints, checkServer } = require("./setup.cjs");

const web = "https://order.example.org/foodkiosk/";
const api = "https://api.example.org/api";
const site = (origin, mode = "production", paymentsEnabled = false) => async url => {
  if (url === web) return new Response('<meta name="food-kiosk-mode" content="' + mode + '">');
  if (url === web + "food-config.js") return new Response('window.FOOD_API_ORIGIN = "' + origin + '";');
  if (url === (origin || web.slice(0, -1)) + "/api/health" || url === api + "/health") {
    return Response.json({ service: "food-kiosk-api", ok: true, paymentsEnabled });
  }
  throw new Error("Unexpected route");
};

test("Pairing supports both separate API EC2 and existing same-site proxy", async () => {
  const proxy = endpoints(web, "");
  assert.equal(proxy.api, web + "api");
  assert.equal(await checkServer(proxy, site("")), false);
  const direct = endpoints("https://order.example.org", "https://api.example.org");
  assert.deepEqual(direct, { site: web, api });
  assert.equal(await checkServer(direct, site("https://api.example.org", "production", true)), true);
});

test("Setup rejects the demo frontend, mismatched API, wrong service and insecure URLs", async () => {
  const config = endpoints(web, api);
  await assert.rejects(checkServer(config, site("", "demo")), /paired frontend/);
  await assert.rejects(checkServer(config, site("")), /must match/);
  await assert.rejects(checkServer(config, async () => Response.json({ ok: true, service: "other" })), /Food API/);
  assert.throws(() => endpoints("http://order.example.org", api));
  assert.throws(() => endpoints(web, api + "?key=1"));
  assert.throws(() => endpoints(web + "admin", api));
});
