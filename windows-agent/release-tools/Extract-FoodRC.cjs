// Make a clean editable source directory from a previously approved application release.
const path = require("node:path");
const fs = require("node:fs");
const rc = require("../desktop/rc-protocol.cjs");
const [input, output] = process.argv.slice(2);
if (!input || !output)
  throw Error("Specify the prior .foodrelease and a new directory.");
const release = JSON.parse(fs.readFileSync(input, "utf8"));
const info = rc.validate(release);
fs.mkdirSync(output);
for (const name of rc.names)
  fs.writeFileSync(path.join(output, name), release.files[name], {
    flag: "wx",
  });
console.log(
  "Verified",
  info.version,
  "and extracted the signed source into",
  output,
);
