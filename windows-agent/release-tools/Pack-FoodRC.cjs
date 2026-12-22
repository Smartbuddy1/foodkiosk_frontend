// From the frontend checkout, pass the folder holding the original signed RC
// files in order. The portal sends each intact release through the existing API.
const fs = require("node:fs");
const path = require("node:path");
const rc = require("../desktop/rc-protocol.cjs");
const [folder, last, output] = process.argv.slice(2);
if (!folder || !/^\d+$/.test(last) || Number(last) < 3 || Number(last) > 13 ||
    !output?.endsWith(".foodrelease"))
  throw Error("Usage: node Pack-FoodRC.cjs folder lastRC output.foodrelease");
const releases = [];
let previous;
for (let number = 2; number <= Number(last); number++) {
  const name = path.join(folder, "Food-Kiosk-rc" + number + ".foodrelease");
  const release = JSON.parse(fs.readFileSync(name, "utf8"));
  const info = rc.validate(release);
  if (info.version !== "1.2.3-rc." + number ||
      (previous && (info.from !== previous.version || info.baseHash !== previous.hash)))
    throw Error("Unexpected release or build at " + name);
  releases.push(release);
  previous = info;
}
const bundle = JSON.stringify({ format: "food-kiosk/sequence-v1", releases });
if (Buffer.byteLength(bundle) > rc.maxBytes) throw Error("Package exceeds 512 KiB");
fs.writeFileSync(output, bundle, {flag:"wx"});
console.log("Packed", releases.length, "verified releases through", previous.version);
