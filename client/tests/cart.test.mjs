import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeCart } from "../src/lib/summarizeCart.ts";
import { getTranslation } from "../src/utils/translations.ts";

const wrap = { id: 1, name: "Smoked Paneer & Pepper Craft Wrap", imageUrl: "/wrap.jpg" };
const fries = { id: 2, name: "Fries", imageUrl: "/fries.jpg" };

test("The order bar groups repeat additions by product without touching kitchen lines", () => {
  const lines = [
    { item: wrap, quantity: 1, variantId: 7, specialInstructions: "No onion" },
    { item: fries, quantity: 2 },
    { item: wrap, quantity: 1, variantId: 8, addons: [{ id: 6 }] },
  ];
  const original = structuredClone(lines);
  assert.deepEqual(summarizeCart(lines), {
    count: 4,
    products: [{ item: wrap, quantity: 2 }, { item: fries, quantity: 2 }],
  });
  assert.deepEqual(lines, original);
});

test("Quantity changes, removal and products sharing a name keep correct counts", () => {
  const second = { ...wrap, id: 3 };
  const lines = [{ item: wrap, quantity: 2 }, { item: second, quantity: 1 }];
  assert.equal(summarizeCart(lines).products.length, 2);
  lines[0].quantity = 3;
  assert.equal(summarizeCart(lines).count, 4);
  assert.deepEqual(summarizeCart(lines.slice(1)), { count: 1, products: [{ item: second, quantity: 1 }] });
  assert.deepEqual(summarizeCart([]), { count: 0, products: [] });
});

test("Hindi and Marathi review actions and totals are localized", () => {
  for (const lang of ["Hindi", "Marathi"]) {
    for (const key of ["Your order", "Items in cart", "Review order", "Est. total", "+{count} more"]) {
      assert.notEqual(getTranslation(lang, key), key);
    }
    assert.match(getTranslation(lang, "+{count} more"), /\{count\}/);
  }
});
