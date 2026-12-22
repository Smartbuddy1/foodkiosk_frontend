// Local fixture for the client dashboard. Run after npm run build.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.FOOD_PLAYWRIGHT || "playwright");
const base = "http://127.0.0.1:57941/foodkiosk/";
const user = {
  id: 2,
  name: "Aarav Shah",
  email: "test@example.invalid",
  role: "admin",
  restaurantId: "cafe",
};
const categories = [
  { id: 1, restaurantId: "cafe", name: "Ice Cream", isActive: true },
];
const devices = [
  "Online",
  "Printer issue",
  "Online",
  "Offline",
  "No check-in",
].map((status, i) => ({
  id: "d" + i,
  number: i + 1,
  kioskCode: "SHOP-0" + (i + 1),
  name: ["Main Counter", "Terrace", "East Wing", "Pickup", "Lobby"][i],
  branch: "Central",
  enabled: true,
  status,
  restaurantId: "cafe",
  restaurant: { name: "Garden Cafe" },
  project: { name: "Main shop" },
}));
const totals = {
  asOf: "2026-12-22",
  revenue: 28745,
  totalOrders: 158,
  averageOrderValue: 181.93,
  liveByStatus: { new: 4, preparing: 6, ready: 2 },
  hourlyVolume: Array.from({ length: 24 }, (_, i) => ({
    hour: String(i).padStart(2, "0") + ":00",
    orders: [
      0, 0, 0, 0, 0, 0, 0, 2, 5, 7, 10, 13, 16, 15, 8, 7, 10, 14, 18, 19, 11, 3,
      0, 0,
    ][i],
  })),
  topItems: [
    "Chocolate Softy",
    "Mango Mastani",
    "Choco Dip Candy",
    "Butterscotch Scoop",
    "Classic Sundae",
  ].map((name, i) => ({ name, quantity: [385, 325, 284, 232, 198][i] })),
  revenueTrend: [13200, 16850, 14500, 21200, 17200, 23800, 28745].map(
    (revenue, i) => ({ date: "2026-12-" + (16 + i), revenue }),
  ),
};
const empty = {
  ...totals,
  revenue: 0,
  totalOrders: 0,
  averageOrderValue: 0,
  topItems: [],
  revenueTrend: [],
  liveByStatus: {},
};
async function run() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const p = await browser.newPage({
      viewport: { width: 1800, height: 1100 },
      deviceScaleFactor: 0.8,
    });
    p.setDefaultTimeout(8000);
    const errors = [],
      requests = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript((user) => {
      localStorage.setItem("food-kiosk-user", JSON.stringify(user));
      localStorage.setItem("food-kiosk-token", "test");
    }, user);
    let noData = false;
    await p.route("**/*", (r) => {
      const url = r.request().url();
      if (!url.startsWith(base)) return r.abort();
      const name = url.slice(base.length).split("?")[0];
      if (!name.startsWith("api/"))
        return r.fulfill({
          path: path.resolve(
            "client/dist",
            name.includes(".") ? name : "index.html",
          ),
        });
      const api = name.slice(4);
      requests.push(url);
      const filter = new URL(url).searchParams.get("kioskId");
      const summary = noData
        ? empty
        : filter
          ? {
              ...totals,
              totalOrders: 27,
              revenue: 3220,
              averageOrderValue: 119.26,
              revenueTrend: [{ date: "2026-12-22", revenue: 3220 }],
            }
          : totals;
      const routes = {
        health: { ok: true, service: "food-kiosk-api" },
        "auth/me": { user },
        "admin/settings": {
          settings: { restaurantId: "cafe", restaurantName: "Garden Cafe" },
        },
        "admin/analytics/summary": { summary },
        devices: { devices: noData ? [] : devices },
        "admin/orders": { orders: [] },
        "admin/menu/categories": { categories, restaurantId: "cafe" },
        "admin/menu/items": { items: [] },
      };
      return r.fulfill({ json: routes[api] || {} });
    });
    const button = (name) =>
      p.getByRole("button", { name, exact: true }).first();
    const shot = async (name) => {
      await p.waitForTimeout(330);
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        name + " page width",
      );
      const cards = await p.locator(".metrics-grid").boundingBox();
      const actions = await p.locator(".quick-actions-grid").boundingBox();
      const graphs = await p.locator(".overview-charts").first().boundingBox();
      assert(
        cards.y + cards.height <= actions.y &&
          actions.y + actions.height <= graphs.y,
      );
      assert(
        await p.evaluate(() =>
          [
            ...document.querySelectorAll(
              ".metric-card,.quick-action-card,.overview-panel,.topbar",
            ),
          ].every((el) => el.scrollWidth <= el.clientWidth + 1),
        ),
        name + " overflow",
      );
      if (process.env.CLIENT_PREVIEW)
        await p.screenshot({
          path: path.join(process.env.CLIENT_PREVIEW, name + ".png"),
          fullPage: true,
        });
    };
    const dash = async () => {
      await button("Dashboard").click();
      await p.locator(".overview .metrics-grid").waitFor();
    };
    await p.goto(base + "admin#dashboard");
    await p.locator("#daily-revenue").waitFor();
    await p
      .locator(".overview-charts")
      .first()
      .locator(".recharts-bar-rectangle")
      .first()
      .waitFor();
    assert.equal(
      await p
        .locator(".overview-charts")
        .first()
        .locator(".recharts-bar-rectangle")
        .count(),
      7,
    );
    assert.deepEqual(await p.locator(".metric-title").allTextContents(), [
      "Paid Orders",
      "Revenue",
      "Avg Order Value",
      "Live Orders",
    ]);
    assert.equal(await p.locator(".machine-donut strong").innerText(), "5");
    assert.equal(await p.locator(".store-best-sellers li").count(), 5);
    assert.equal(await button("Add Client").count(), 0);
    await shot("client-dashboard");
    await button("Dark dashboard").click();
    await p.locator(".food-admin[data-theme=dark]").waitFor();
    await shot("client-dark");
    await button("Dark dashboard").click();
    for (const width of [1366, 1080, 820, 390, 320]) {
      await p.setViewportSize({ width, height: 900 });
      await shot("client-" + width);
    }
    await p.setViewportSize({ width: 1600, height: 1020 });
    await p
      .locator(".machine-legend a")
      .filter({ hasText: "Printer issue" })
      .click();
    await p.getByRole("link", { name: "Clear kiosk filters" }).waitFor();
    await p
      .locator(".admin-main")
      .getByText("Terrace", { exact: true })
      .first()
      .waitFor();
    assert.equal(
      await p
        .locator(".admin-main")
        .getByText("Main Counter", { exact: true })
        .count(),
      0,
    );
    await p.getByRole("link", { name: "Clear kiosk filters" }).click();
    await p
      .locator(".admin-main")
      .getByText("Main Counter", { exact: true })
      .first()
      .waitFor();
    await dash();
    await p.locator(".dashboard-kiosk select").selectOption("d0");
    await p
      .locator(".metric-value")
      .filter({ hasText: /^27$/ })
      .first()
      .waitFor();
    assert.equal(await p.locator(".machine-donut strong").innerText(), "1");
    assert.match(await p.locator(".collection-total").innerText(), /3,220/);
    await p.locator(".machine-donut").click();
    await p.getByRole("link", { name: "Clear kiosk filters" }).waitFor();
    await p
      .locator(".admin-main")
      .getByText("Main Counter", { exact: true })
      .first()
      .waitFor();
    assert.equal(
      await p
        .locator(".admin-main")
        .getByText("Terrace", { exact: true })
        .count(),
      0,
    );
    await dash();
    await button("View Orders").click();
    await p.getByText("No orders match the current filters.").waitFor();
    assert.equal(await p.locator(".dashboard-kiosk select").inputValue(), "d0");
    await dash();
    await button("Add Product").click();
    await p.locator(".photo-input").waitFor();
    await p.keyboard.press("Escape");
    await dash();
    await button("Manage Kiosks").click();
    await button("Shop branding & inactivity").waitFor();
    await p
      .locator(".admin-main")
      .getByText("Terrace", { exact: true })
      .first()
      .waitFor();
    noData = true;
    await p.goto(base + "admin#dashboard");
    await p.reload();
    await p.getByText("No revenue in the last 7 days").waitFor();
    assert.equal(await p.locator(".machine-donut strong").innerText(), "0");
    assert(requests.some((s) => s.includes("/admin/orders?kioskId=d0")));
    assert(!requests.some((s) => s.includes("/super-admin/")));
    assert.deepEqual(errors, []);
    console.log(
      "PASS client layout, charts, theme, kiosk filters, shortcuts, empty states and scoped requests",
    );
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
