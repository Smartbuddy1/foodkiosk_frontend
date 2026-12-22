// After the production build. Only a local fixture supplies the kiosk status.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.FOOD_PLAYWRIGHT || "playwright");
const { fallbackItems: items, fallbackCategories: categories } = require(
  path.resolve("client/src/data/fallbackMenu.ts"),
);
const dist = path.resolve(process.env.FOOD_STATUS_DIST || "client/dist");
const site = "http://127.0.0.1:57941/foodkiosk/";

async function run() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1080, height: 1920 },
    });
    page.setDefaultTimeout(6500);
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (!url.startsWith(site)) return route.abort();
      const name = url.slice(site.length).split("?")[0];
      if (name.startsWith("api/menu/"))
        return route.fulfill({ json: { categories, items } });
      if (name.startsWith("api/") || name === "food-config.js")
        return route.abort();
      return route.fulfill({ path: path.join(dist, name || "index.html") });
    });
    await page.clock.install();
    await page.addInitScript(() => {
      window.foodDevice = {
        upiQr: true,
        status: async () => ({
          restaurantId: "shop",
          kioskId: "one",
          issue: window.currentIssue || null,
        }),
      };
    });
    await page.goto(site);
    const notice = page.locator("main.kiosk > [role=status]");
    const start = page.locator(".kiosk-welcome button");
    await page.waitForFunction(
      () => document.querySelector(".kiosk-welcome button")?.disabled === false,
    );
    const update = async (issue) => {
      await page.evaluate((value) => {
        window.currentIssue = value;
      }, issue);
      await page.clock.fastForward(2200);
      await page.waitForTimeout(60);
    };
    for (const [issue, expected] of [
      ["Internet offline", "Reconnecting to kiosk service\u2026"],
      ["Kiosk offline", "Reconnecting to kiosk service\u2026"],
      [
        "Kiosk offline \u00b7 Internet offline",
        "Reconnecting to kiosk service\u2026",
      ],
      ["Kiosk agent offline", "Kiosk agent offline"],
      ["Printer issue", "Printer issue"],
      ["Kiosk offline \u00b7 Printer issue", "Printer issue"],
    ]) {
      await update(issue);
      assert.deepEqual(await notice.allTextContents(), [expected]);
      assert(await start.isDisabled());
    }
    await update(null);
    assert.equal(await notice.count(), 0);
    assert(await start.isEnabled());
    await start.click();
    await page.locator(".kiosk-choice button[lang=en]").click();
    await page.locator(".kiosk-choice .grid button").first().click();
    await page.locator(".kiosk-products article").first().waitFor();
    await update("Internet offline");
    await update("Internet offline");
    assert.deepEqual(await notice.allTextContents(), [
      "Reconnecting to kiosk service\u2026",
    ]);
    await update(null);
    assert.equal(await notice.count(), 0);
    console.log(
      "PASS one notice on welcome and menu, repeated checks, legacy labels, printer and reconnect",
    );
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
