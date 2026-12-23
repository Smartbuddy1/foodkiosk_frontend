// Run from the repo root after npm run build. Uses a local product catalog and no real accounts.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.FOOD_PLAYWRIGHT || "playwright");
const { fallbackItems, fallbackCategories: categories } = require(
  path.resolve("client/src/data/fallbackMenu.ts"),
);
const site = "http://127.0.0.1:57941/foodkiosk/";
const items = Array.from({ length: 6 }, (_, id) => ({
  ...fallbackItems[0],
  id: id + 1,
  imageUrl: "/menu/photos/" + id + "?restaurantId=1",
  name: ["Soft Serve", "Candy", "Milkshake", "Sundae", "Cone", "Fruit Shake"][
    id
  ],
  price: id === 3 ? 1999 : 100,
  description: id === 3 ? "Made fresh to order." : "",
}));
const user = {
  id: 3,
  role: "admin",
  restaurantId: "1",
  name: "Test",
  email: "test@example.invalid",
};

async function test() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const errors = [];
  try {
    const page = await browser.newPage({
      viewport: { width: 1380, height: 910 },
    });
    page.setDefaultTimeout(8000);
    page.on("pageerror", (error) => errors.push(error.message));
    // Test tall, square, wide and missing photos in the same grid.
    const images = await page.evaluate(() =>
      [
        [706, 1024],
        [600, 600],
        [800, 400],
        [500, 700],
        [900, 500],
      ].map(([w, h]) => {
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        return canvas.toDataURL("image/jpeg").split(",")[1];
      }),
    );
    let saved;
    await page.route("**/*", (route) => {
      const target = route.request().url();
      if (!target.startsWith(site)) return route.abort();
      const name = target.slice(site.length).split("?")[0];
      if (!name.startsWith("api/"))
        return route.fulfill({
          path: path.resolve(
            "client/dist",
            name.includes(".") ? name : "index.html",
          ),
        });
      if (name.startsWith("api/menu/photos/")) {
        const id = Number(name.split("/").at(-1));
        if (id === 5) return route.fulfill({ status: 404, body: "" });
        return route.fulfill({
          contentType: "image/jpeg",
          body: Buffer.from((id === 0 && saved) || images[id], "base64"),
        });
      }
      if (
        name === "api/admin/menu/items/1" &&
        route.request().method() === "PUT"
      ) {
        saved = route.request().postDataJSON().imageUrl.split(",")[1];
        return route.fulfill({ json: { item: items[0] } });
      }
      return route.fulfill({
        json: {
          user,
          settings: {},
          items,
          categories,
          restaurantId: "1",
          ok: true,
          service: "food-kiosk-api",
        },
      });
    });
    await page.addInitScript((user) => {
      if (location.pathname.endsWith("/admin")) {
        localStorage.setItem("food-kiosk-user", JSON.stringify(user));
        localStorage.setItem("food-kiosk-token", "fixture");
      } else
        window.foodDevice = {
          upiQr: true,
          async payment(action) {
            if (action !== "quote") throw Error("Unexpected payment operation");
            return { subtotal: 100, total: 100, tax: 0, discount: 0, packagingCharge: 0 };
          },
          status: async () => ({
            restaurantId: "1",
            kioskId: "counter",
            issue: null,
          }),
        };
    }, user);
    const fit = async (selector, expected = "contain") => {
      const photo = page.locator(selector).first();
      await photo.waitFor({ state: "attached" });
      await photo.evaluate((img) => img.decode());
      assert.equal(
        await photo.evaluate((img) => getComputedStyle(img).objectFit),
        expected,
        selector,
      );
    };
    await page.goto(site + "admin#products");
    await fit(".product-name img");
    await page.locator(".product-actions button").first().click();
    await page.locator(".photo-input input[type=file]").setInputFiles(
      process.env.FOOD_TEST_IMAGE || {
        name: "portrait.jpg",
        mimeType: "image/jpeg",
        buffer: Buffer.from(images[0], "base64"),
      },
    );
    await fit(".photo-input img[src^='data:']");
    const ratio = await page
      .locator(".photo-input img")
      .evaluate((img) => img.naturalWidth / img.naturalHeight);
    assert(
      Math.abs(ratio - 706 / 1024) < 0.002,
      "admin upload changed the portrait aspect ratio",
    );
    await page.getByRole("button", { name: "Save product" }).click();
    await page.locator(".photo-input").waitFor({ state: "detached" });
    assert(saved);
    await page.goto(site);
    await page.locator(".kiosk-welcome button").click();
    await page.locator(".kiosk-choice button[lang=en]").click();
    await page.locator(".kiosk-choice .grid button").first().click();
    await fit("img.kiosk-product-photo", "cover");
    await page.locator("span.kiosk-product-photo").waitFor();
    for (const [width, height] of [
      [390, 844],
      [540, 960],
      [720, 1280],
      [864, 1536],
      [1080, 1920],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height });
      const result = await page
        .locator(".kiosk-products article")
        .evaluateAll((cards) =>
          cards.map((card) => {
            const desc = card.querySelector(".product-info p");
            const title = card.querySelector("h2").getBoundingClientRect();
            const image = card.querySelector(".kiosk-product-photo");
            const price = card.querySelector("strong");
            const actions = price.parentElement.getBoundingClientRect();
            const button = card.querySelector("button").getBoundingClientRect();
            const size = parseFloat(
              getComputedStyle(document.documentElement).fontSize,
            );
            return {
              fit: getComputedStyle(image).objectFit,
              height: card.getBoundingClientRect().height,
              photoHeight: image.getBoundingClientRect().height,
              photoWidth: image.getBoundingClientRect().width,
              photoPosition: getComputedStyle(image).objectPosition,
              cardWidth: card.clientWidth,
              actionsBottom:
                card.getBoundingClientRect().bottom - actions.bottom,
              afterImage:
                (title.top - image.getBoundingClientRect().bottom) / size,
              desc: !!desc,
              overflow: card.scrollWidth - card.clientWidth,
              button: button.bottom - card.getBoundingClientRect().bottom,
            };
          }),
        );
      assert.equal(result.length, 6);
      for (const [i, item] of result.entries()) {
        if (i < 5) {
          assert.equal(item.fit, "cover");
          assert.equal(item.photoPosition, "50% 50%");
        }
        assert(Math.abs(item.photoWidth - item.photoHeight) <= 1, "square menu photo");
        assert(Math.abs(item.photoWidth - item.cardWidth) <= 1, "full width");
        if (i !== 3)
          assert(!item.desc, "empty description still reserves space");
        assert(
          item.afterImage < 1 && item.overflow <= 1 && item.button < 0,
          JSON.stringify({ width, i, item }),
        );
      }
      for (const field of ["height", "photoHeight", "actionsBottom"]) {
        const values = result.map((card) => card[field]);
        assert(
          Math.max(...values) - Math.min(...values) <= 1,
          JSON.stringify({ width, field, values }),
        );
      }
      assert.equal(
        await page
          .locator(".kiosk-products")
          .evaluate(
            (el) => getComputedStyle(el).gridTemplateColumns.split(" ").length,
          ),
        width >= 540 ? 3 : 2,
      );
    }
    await page.setViewportSize({ width: 1080, height: 1920 });
    await page.locator(".kiosk-products article button").first().click();
    await fit(".detail-photo");
    await page.locator(".detail-actions .kiosk-action").click();
    await fit("img.cart-thumbnail");
    await page.locator(".menu-cart-summary").click();
    await fit(".cart-items img");
    await page.locator(".kiosk-cart .kiosk-action").click();
    await fit(".review-items img");
    await page.locator(".kiosk-review .kiosk-action:enabled").waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "PASS admin upload, mixed aspect ratios, fallback, six kiosk sizes, details, cart and order review",
    );
  } finally {
    await browser.close();
  }
}
test().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
