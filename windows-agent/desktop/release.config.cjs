const feed = new URL(process.env.KIOSK_RELEASE_FEED || "");
if (
  feed.protocol !== "https:" ||
  feed.username ||
  feed.password ||
  feed.search ||
  feed.hash
)
  throw new Error("Use a public HTTPS release directory URL");
const publisher = process.env.KIOSK_SIGNER_NAME;
if (!publisher)
  throw new Error(
    "KIOSK_SIGNER_NAME must match the signing certificate publisher",
  );
module.exports = {
  appId: "in.aaryainnovtech.foodkiosk",
  productName: "Food Kiosk Agent",
  directories: { app: "desktop", output: "release/food-kiosk" },
  electronVersion: require("electron/package.json").version,
  files: ["main.cjs", "preload.cjs", "updates.cjs", "printer.cjs", "setup.*", "setup-preload.cjs",
    "operator.cjs", "exit-guard.cjs", "exit-preload.cjs", "exit.html", "exit.js", "package.json",
    "bootstrap.cjs", "rc-protocol.cjs", "rc-runtime.cjs"],
  asar: true,
  forceCodeSigning: true,
  win: {
    target: "nsis",
    signtoolOptions: { publisherName: publisher },
    verifyUpdateCodeSignature: true,
  },
  nsis: { oneClick: true, perMachine: false, runAfterFinish: true },
  publish: [
    {
      provider: "generic",
      url: feed.href.endsWith("/") ? feed.href : feed.href + "/",
    },
  ],
};
