const test = require("node:test");
const assert = require("node:assert/strict");
const { connect, pairDevice } = require("./setup.cjs");
const config={api:"https://example.org/api"};
const key="ab".repeat(32);

test("Only a validated device key leaves the setup exchange",async()=>{
  const entry={kioskCode:" shop-22 ",passcode:"1234567890"};
  assert.equal(await connect(config,entry,async(url,options)=>{
    assert.equal(url,config.api+"/devices/pair");
    assert.equal(options.redirect,"error");
    assert.deepEqual(JSON.parse(options.body),{...entry,kioskCode:"SHOP-22"});
    return Response.json({key,restaurantId:"shop"});
  }),key);
  await assert.rejects(connect(config,entry,async()=>Response.json({restaurantId:"shop"})),/failed/);
  await assert.rejects(connect(config,{...entry,passcode:""}),/10-digit/);
});
test("New installs use only the kiosk ID and passcode, even when payments are disabled", async () => {
  const web = "https://aaryainnovtech.com/foodkiosk/";
  const input = { kioskCode: " shop-22 ", passcode: "0123456789",
    api: "https://invalid.invalid/api", site: "https://invalid.invalid/", key,
    startup: false, printer: "Print to PDF" };
  let paired = 0;
  const profile = await pairDevice(input, async (url, options) => {
    assert.equal(options.redirect, "error");
    if (url === web) return new Response('<meta name="food-kiosk-mode" content="production">');
    if (url === web + "food-config.js") return new Response('window.FOOD_API_ORIGIN = "";');
    if (url === web + "api/health") return Response.json({
      ok: true, service: "food-kiosk-api", paymentsEnabled: false,
    });
    assert.equal(url, web + "api/devices/pair");
    assert.equal(options.headers["x-kiosk-key"], undefined);
    assert.deepEqual(JSON.parse(options.body), { kioskCode: "SHOP-22", passcode: input.passcode });
    paired++;
    return Response.json({ key, restaurantId: "shop" });
  });
  assert.equal(paired, 1);
  const {exitVerifier, ...connection} = profile;
  assert.deepEqual(connection, { site: web, api: web + "api", key, autoPrinter: true, startup: true });
  assert.equal(JSON.stringify(profile).includes(input.passcode), false);
  const check = require("./exit-guard.cjs").exitAttempts(exitVerifier);
  assert.equal(await check(input.passcode), null);
});

test("No passcode exchange with a demo site or a mismatched frontend", async () => {
  let submissions = 0;
  for (const api of ["", "https://invalid.invalid/api"]) {
    await assert.rejects(pairDevice({ kioskCode: "SHOP", passcode: "1234567890" }, async (url, options) => {
      if (options.method === "POST") submissions++;
      if (url.endsWith("/health")) return Response.json({ ok: true, service: "food-kiosk-api" });
      if (url.endsWith(".js")) return new Response('window.FOOD_API_ORIGIN = "' + api + '";');
      return new Response('<meta name="food-kiosk-mode" content="' + (api ? "production" : "demo") + '">');
    }), /paired frontend|must match/);
  }
  assert.equal(submissions, 0);
  await assert.rejects(connect(config, { key }), /10-digit/);
});
