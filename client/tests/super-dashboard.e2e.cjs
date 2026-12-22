// Run after npm run build. Chrome uses local assets and sample API responses only.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.FOOD_PLAYWRIGHT || "playwright");
const url = "http://127.0.0.1:57942/foodkiosk/";
const user = { id: 1, role: "super_admin", email: "admin@example.invalid", name: "Admin" };
const shop = {
  id: "shop",
  name: "Cafe",
  isActive: true,
  projects: [{ id: "one", name: "Main", isActive: true, restaurantId: "shop" }],
  users: [],
};
const statuses = [...Array(14).fill("Online"), ...Array(206).fill("Offline"), "No check-in"];
const devices = statuses.map((status, i) => ({
  id: "device-" + i,
  kioskCode: "CAFE-" + i,
  name: "Counter " + i,
  restaurant: shop,
  restaurantId: shop.id,
  enabled: true,
  number: i + 1,
  status,
}));
const data = {
  health: { ok: true, service: "food-kiosk-api" },
  "auth/me": { user },
  "super-admin/restaurants": {
    restaurants: [shop],
    asOf: "2026-12-22",
    revenue: 12540.25,
    trend: [55, 93, 72, 110, 92, 141, 17].map((revenue, i) => ({
      date: "2026-12-" + (16 + i),
      revenue,
    })),
  },
  devices: { devices },
};
async function run() {
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--disable-gpu"],
  });
  try {
    const p = await browser.newPage({ viewport: { width: 1840, height: 1000 } });
    const errors = [];
    p.setDefaultTimeout(6000);
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript((user) => {
      localStorage.setItem("food-kiosk-user", JSON.stringify(user));
      localStorage.setItem("food-kiosk-token", "test");
    }, user);
    await p.route("**/*", (r) => {
      if (!r.request().url().startsWith(url)) return r.abort();
      const name = r.request().url().slice(url.length).split("?")[0];
      if (name.startsWith("api/")) return r.fulfill({ json: data[name.slice(4)] || {} });
      return r.fulfill({
        path: path.resolve("client/dist", name.includes(".") ? name : "index.html"),
      });
    });
    const shot = async (name, fullPage = false) => {
      await p.waitForTimeout(320);
      const totals = p.getByRole("region", { name: "Account totals" });
      assert.deepEqual(await totals.locator(".metric-title").allTextContents(), [
        "Total Clients", "Total Projects", "Total Kiosks", "Paid Revenue",
      ]);
      const cards = await totals.boundingBox();
      const actions = await p.getByRole("region", { name: "Quick actions" }).boundingBox();
      const charts = await p.locator(".overview-charts").boundingBox();
      assert.ok(cards.y + cards.height <= actions.y, name + " totals above shortcuts");
      assert.ok(actions.y + actions.height <= charts.y, name + " shortcuts above charts");
      if (process.env.FOOD_DASHBOARD_PREVIEWS)
        await p.screenshot({
          path: path.join(process.env.FOOD_DASHBOARD_PREVIEWS, name + ".png"),
          fullPage,
        });
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name);
    };
    const button = (name) => p.getByRole("button", { name, exact: true }).first();
    await p.goto(url + "admin#dashboard");
    await p.locator(".recharts-bar-rectangle").first().waitFor();
    await shot("dashboard-desktop");
    assert.equal(await p.locator(".recharts-bar-rectangle").count(), 7);
    assert.equal(await p.locator(".collection-total b").innerText(), "₹580");
    assert.equal(await p.locator(".machine-donut strong").innerText(), "221");
    for (const [label, dialog] of [
      ["Add Client", "Add Client"],
      ["New Project", "New Project"],
      ["Assign Machine", "Assign Kiosk"],
    ]) {
      await button(label).click();
      await p.getByRole("dialog", { name: dialog }).waitFor();
      if (label === "Assign Machine") await p.getByLabel("Kiosk Passcode").waitFor();
      await button("Cancel").click();
    }
    await button("Dark dashboard").click();
    await p.reload();
    await p.locator('.overview[data-theme="dark"]').waitFor();
    await shot("dashboard-dark");
    await button("Dark dashboard").click();
    await p.locator(".machine-legend a").filter({ hasText: "No check-in" }).click();
    await button("Clear No check-in filter").waitFor();
    assert.equal(await p.locator("tbody tr").count(), 1);
    await button("Clear No check-in filter").click();
    await p.locator("tbody tr").nth(220).waitFor();
    await button("Dashboard").click();
    await p.locator(".overview-charts").waitFor();
    for (const width of [1440, 1280, 1080, 768, 390, 320]) {
      await p.setViewportSize({ width, height: width >= 1200 ? 900 : 960 });
      await shot("dashboard-" + width, width < 1200);
      for (const selector of [
        ".recharts-xAxis .recharts-cartesian-axis-tick-value",
        ".recharts-label-list text",
      ]) {
        const bounds = await p
          .locator(selector)
          .evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().toJSON()));
        assert.equal(bounds.length, 7, selector + " at " + width);
        assert.ok(
          bounds.every((box, i) => !i || bounds[i - 1].right < box.left),
          selector + " overlap at " + width,
        );
      }
    }
    data.devices.devices = [];
    data["super-admin/restaurants"].trend = [];
    await p.reload();
    await p.locator(".no-collections").waitFor();
    await shot("dashboard-empty", true);
    assert.equal(await p.locator(".machine-donut strong").innerText(), "0");
    assert.deepEqual(errors, []);
    console.log(
      "PASS all dashboard shortcuts, 7 revenue bars, theme, status filter and empty states",
    );
  } finally {
    await browser.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
