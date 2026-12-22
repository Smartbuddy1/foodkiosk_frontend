// Separate identity and no Windows update feed for the unsigned pilot.
module.exports = {
  appId: "in.aaryainnovtech.foodkiosk.pilot",
  productName: "Food Kiosk Pilot",
  extraMetadata: { productName: "Food Kiosk Pilot", pilot: true },
  directories: { app: "desktop", output: "release/pilot" },
  electronVersion: require("electron/package.json").version,
  electronDist: require("node:path").join(require.resolve("electron/package.json"), "..", "dist"),
  files: ["main.cjs", "preload.cjs", "updates.cjs", "printer.cjs", "setup.*", "setup-preload.cjs", "package.json"],
  asar: true,
  win: { target: "nsis", signAndEditExecutable: false },
  nsis: {
    oneClick: false, perMachine: false, allowElevation: false,
    createDesktopShortcut: true, runAfterFinish: true,
    artifactName: "Food-Kiosk-Pilot-Setup-${version}-x64.exe",
  },
  publish: null,
};
