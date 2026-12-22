// Invoked on the release workstation only. The private key arrives over stdin.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const rc = require("../desktop/rc-protocol.cjs");
const [previous, next, output, notes] = process.argv.slice(2);
function files(dir) {
  return Object.fromEntries(
    rc.names.map((name) => [
      name,
      fs.readFileSync(path.join(dir, name), "utf8"),
    ]),
  );
}
function signRelease() {
  if (!output?.endsWith(".foodrelease") || !notes?.trim())
    throw Error("Choose an output .foodrelease and notes.");
  const old = fs.statSync(previous).isDirectory()
    ? { version: rc.baseline, hash: rc.digest(files(previous)) }
    : rc.validate(JSON.parse(fs.readFileSync(previous, "utf8")));
  const from = old.version;
  const release = {
    format: rc.format,
    from,
    version: rc.nextVersion(from),
    baseHash: old.hash,
    notes,
    files: files(next),
  };
  if (rc.digest(release.files) === old.hash)
    throw Error("No application files changed.");
  const privateKey = crypto.createPrivateKey({
    format: "der",
    type: "pkcs8",
    key: Buffer.from(fs.readFileSync(0, "utf8").trim(), "base64"),
  });
  release.signature = crypto
    .sign(null, rc.signingData(release), privateKey)
    .toString("base64");
  const info = rc.validate(release);
  fs.writeFileSync(output, JSON.stringify(release), { flag: "wx" });
  console.log("Verified", info.from, "->", info.version, info.hash);
}
signRelease();
