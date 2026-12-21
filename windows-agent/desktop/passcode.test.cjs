const test = require("node:test");
const assert = require("node:assert/strict");
const { connect } = require("./setup.cjs");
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
test("Existing keys still check the printer-safe heartbeat",async()=>{
  assert.equal(await connect(config,{key},async(url,options)=>{
    assert.equal(url,config.api+"/devices/heartbeat");
    assert.equal(options.headers["x-kiosk-key"],key);
    assert.deepEqual(JSON.parse(options.body),{issue:"Printer issue"});
    return Response.json({restaurantId:"shop"});
  }),key);
});
