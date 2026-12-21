// Paired-kiosk and browser checks with a local Checkout double. All network is intercepted.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.FOOD_PLAYWRIGHT || "playwright");
const { fallbackItems: items, fallbackCategories: categories } = require(
  path.resolve("client/src/data/fallbackMenu.ts"),
);
const url = "http://127.0.0.1:57941/foodkiosk/";
const sdk = "https://checkout.razorpay.com/v1/checkout.js";
async function test() {
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--disable-gpu"],
  });
  try {
    for (const scenario of [
      "capture",
      "dismiss",
      "browser",
      "lost",
      "blocked",
    ]) {
      let requests = 0;
      const page = await browser.newPage({
        viewport: { width: 1080, height: 1920 },
      });
      page.setDefaultTimeout(15000);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.route("**/*", (route) => {
        const target = route.request().url();
        if (target === sdk) {
          requests++;
          if (scenario === "blocked") return route.abort();
          return route.fulfill({
            contentType: "text/javascript",
            body: "window.Razorpay = class { constructor(options){window.opts=options} open(){window.opens=(window.opens||0)+1} close(){window.closedCheckout=true} }",
          });
        }
        if (!target.startsWith(url)) return route.abort();
        const name = target.slice(url.length).split("?")[0];
        if (name.startsWith("api/menu/"))
          return route.fulfill({ json: { categories, items } });
        if (name.startsWith("api/")) return route.abort();
        return route.fulfill({
          path: path.resolve("client/dist", name || "index.html"),
        });
      });
      await page.addInitScript((scenario) => {
        if (scenario === "browser") return;
        window.calls = [];
        window.foodDevice = {
          upiQr: true,
          status: async () => ({ restaurantId: "fixture", issue: null }),
          async payment(action, data) {
            window.calls.push({ action, data });
            if (action === "quote")
              return {
                subtotal: 100,
                discount: 0,
                tax: 5,
                packagingCharge: 0,
                total: 105,
              };
            if (action === "create")
              return {
                id: "order_desktop",
                checkoutKeyId: "rzp_test_fixture",
                amount: 10500,
                expiresAt: Date.now() + 180000,
              };
            if (action === "qr-cancel") return { status: "closed" };
            if (action === "verify")
              throw Error("simulate interrupted callback");
            if (action === "qr-status" && window.paid)
              return {
                status: "paid",
                order: {
                  id: 132,
                  tokenNumber: 42,
                  total: 105,
                  items: [{ quantity: 1, unitPrice: 100, name: "Soup", id: 1 }],
                },
              };
            return { status: "pending" };
          },
        };
        if (scenario !== "capture")
          sessionStorage.setItem(
            "food-upi-qr",
            JSON.stringify({
              id: "order_desktop",
              checkoutKeyId: "rzp_test_fixture",
              amount: 10500,
              expiresAt: Date.now() + 180000,
            }),
          );
      }, scenario);
      await page.goto(url);
      if (scenario === "capture" || scenario === "browser") {
        await page.locator(".kiosk-welcome button").click();
        await page.locator(".kiosk-choice button[lang=en]").click();
        await page.locator(".kiosk-choice .grid button").first().click();
        await page.locator(".kiosk-products article button").first().click();
        await page.locator(".detail-actions .kiosk-action").click();
        await page.locator(".menu-cart-summary").click();
        await page.locator(".kiosk-cart .kiosk-action").click();
        await page.locator(".kiosk-review .kiosk-action").click();
      }
      if (scenario === "browser") {
        await page.locator(".upi-demo").waitFor();
        assert.equal(requests, 0);
      } else if (scenario === "blocked") {
        await page.getByText("Reload QR image").waitFor();
        await page.locator(".upi-back").last().click();
        await page.locator(".kiosk-welcome").waitFor();
      } else {
        await page.waitForFunction(() => window.opens === 1);
        const data = await page.evaluate(() => ({
          order: window.opts.order_id,
          key: window.opts.key,
          amount: window.opts.amount,
          display: window.opts.config.display,
          hidden: window.opts.hidden,
          calls: window.calls,
        }));
        assert.equal(data.amount, 10500);
        assert.equal(data.order, "order_desktop");
        assert.deepEqual(data.display.blocks.kiosk.instruments, [
          { method: "upi", flows: ["qr"] },
        ]);
        assert.equal(data.display.preferences.show_default_blocks, false);
        assert.deepEqual(data.hidden, { contact: true, email: true });
        assert.equal(requests, 1);
        if (scenario === "dismiss") {
          await page.evaluate(() => window.opts.modal.ondismiss());
          await page.locator(".kiosk-welcome").waitFor();
          assert.equal(await page.locator(".kiosk-receipt").count(), 0);
        } else {
          if (scenario === "capture") {
            assert.equal(
              data.calls.find((c) => c.action === "create").data.checkoutQr,
              true,
            );
            await page.evaluate(() =>
              window.opts.handler({
                razorpay_order_id: "order_desktop",
                razorpay_payment_id: "pay_mock",
                razorpay_signature: "mock",
              }),
            );
            await page.waitForFunction(() =>
              window.calls.some((c) => c.action === "verify"),
            );
            assert.equal(await page.locator(".kiosk-receipt").count(), 0);
          }
          await page.evaluate(() => {
            window.paid = true;
          });
          await page.locator(".kiosk-receipt").waitFor();
          assert.equal(
            await page.locator(".kiosk-receipt h1").innerText(),
            "#042",
          );
          assert.equal(
            await page.evaluate(() => sessionStorage.getItem("food-upi-qr")),
            null,
          );
          assert.ok(await page.evaluate(() => window.closedCheckout));
        }
      }
      assert.deepEqual(errors, []);
      console.log("PASS kiosk checkout", scenario);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
