import { test } from "node:test";
import assert from "node:assert/strict";
import { getKioskMode } from "../src/lib/kioskMode.ts";

const browser = {
  demoBuild: false,
  hasDevice: false,
  userAgent: "Chrome/141.0",
  previewPath: false,
  menuId: null,
};

test("The public browser URL uses the sample menu and simulated checkout in both builds", () => {
  for (const demoBuild of [false, true]) {
    assert.deepEqual(getKioskMode({ ...browser, demoBuild }), {
      preview: true, hostedDemo: true, previewClient: "", previewMenu: "",
    });
  }
});

test("Product previews keep the chosen restaurant and never enable real payments", () => {
  const input = { ...browser, menuId: "restaurant-a" };
  assert.equal(getKioskMode(input).previewClient, "");
  for (const route of [{ previewPath: true }, { demoBuild: true }]) {
    assert.deepEqual(getKioskMode({ ...input, ...route }), {
      preview: true, hostedDemo: false, previewClient: input.menuId, previewMenu: input.menuId,
    });
  }
  assert.equal(getKioskMode({ ...browser, devClient: "dev" }).previewClient, "dev");
});

test("A paired kiosk or an Electron shell with a failed preload still requires the agent", () => {
  for (const device of [{ hasDevice: true }, { userAgent: "Chrome/141.0 Electron/39.0" }]) {
    for (const demoBuild of [false, true]) {
      for (const previewPath of [false, true]) {
        assert.deepEqual(getKioskMode({ ...browser, ...device, demoBuild, previewPath, menuId: "other" }), {
          preview: false, hostedDemo: false, previewClient: "", previewMenu: "",
        });
      }
    }
  }
});
