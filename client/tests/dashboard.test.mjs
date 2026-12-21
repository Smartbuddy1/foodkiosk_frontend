import { test } from "node:test";
import assert from "node:assert/strict";
import { series, week, statusSegments } from "../src/pages/chartData.ts";
import { getTranslation } from "../src/utils/translations.ts";
import { fallbackCategories, fallbackItems } from "../src/data/fallbackMenu.ts";
import { marathiMenu } from "../src/data/marathiMenu.ts";

test("Kiosk segments cover each device once, including unknown or missing check-ins", () => {
  assert.deepEqual(statusSegments([]), []);
  assert.equal(statusSegments(["Online"])[0].portion, 1);
  const segments = statusSegments([
    "Online",
    "Printer issue",
    "Offline",
    "Disabled",
    "Online",
    "No check-in",
    "unrecognized",
  ]);
  assert.equal(
    segments.reduce((n, s) => n + s.value, 0),
    7,
  );
  assert.equal(segments.find((s) => s.label === "Online").value, 2);
  assert.equal(segments.find((s) => s.label === "Unknown").value, 1);
  assert.match(segments.at(-1).stop, / 100%$/);
});

test("Last seven dates cross year boundaries, fill gaps and exclude out-of-period revenue", () => {
  const result = week(
    [
      { date: "2025-12-25", revenue: 100 },
      { date: "2025-12-26", revenue: 20.5 },
      { date: "2026-01-01", revenue: 340 },
      { date: "2026-01-02", revenue: 60 },
    ],
    "2026-01-01",
  );
  assert.deepEqual(
    result.map((v) => v.revenue),
    [20.5, 0, 0, 0, 0, 0, 340],
  );
});

test("Analytics includes leap day and stops at the server's India date within the FY", () => {
  const daily = series(
    [{ name: "2024-02-29", value: 17 }],
    "2024-02-28",
    "2024-03-01",
    "day",
    "2024-03-03",
  );
  assert.deepEqual(
    daily.map((d) => d.value),
    [0, 17, 0],
  );
  const fy = series(
    [
      { name: "2026-04", value: 1.25 },
      { name: "2026-06", value: 50 },
    ],
    "2026-04-01",
    "2027-03-31",
    "month",
    "2026-06-01",
  );
  assert.deepEqual(
    fy.map((d) => d.value),
    [1.25, 0, 50],
  );
});

test("Marathi controls are separate from sample catalog names", () => {
  assert.equal(getTranslation("Marathi", "Order Token"), "ऑर्डर टोकन");
  assert.equal(getTranslation("English", "Order Token"), "Order Token");
  assert.equal(getTranslation("Hindi", "Menu"), "मेनू");
  assert.notEqual(marathiMenu(fallbackItems[0].description), fallbackItems[0].description);
  assert.equal(marathiMenu("My Cafe"), "My Cafe");
  assert.equal(getTranslation("Marathi", "constructor"), "constructor");
});

test("Catalog names stay original for categories, products, sizes and add-ons", () => {
  for (const { name } of fallbackCategories) assert.equal(marathiMenu(name), name);
  for (const { name, variants, addons } of fallbackItems) {
    assert.equal(marathiMenu(name), name);
    for (const { label } of [...variants, ...addons]) assert.equal(marathiMenu(label), label);
  }
});
