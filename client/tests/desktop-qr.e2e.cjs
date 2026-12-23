// Run after npm run build. All gateway, device and network calls are local fixtures.
const assert = require("node:assert/strict");
const path = require("node:path");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { QRCodeSVG } = require("qrcode.react");
const { chromium } = require(process.env.FOOD_PLAYWRIGHT || "playwright");
const { fallbackItems, fallbackCategories: categories } = require(path.resolve("client/src/data/fallbackMenu.ts"));
const items = [{ ...fallbackItems[0], price: 100, name: "Chocolate soft serve" }];
const site = "http://127.0.0.1:57941/foodkiosk/";
const image = "https://rzp.io/i/fixture";
const fixture = renderToStaticMarkup(React.createElement(QRCodeSVG, {
  value: "Food Kiosk sample only. No payment.", size: 420, marginSize: 4,
  xmlns: "http://www.w3.org/2000/svg",
}));
// Match Razorpay's tall image with a non-payable code in the middle square.
const poster = '<svg xmlns="http://www.w3.org/2000/svg" width="674" height="1644">' +
  '<g transform="translate(127 612)">' + fixture + '</g></svg>';
async function test() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    for (const scenario of ["capture", "takeaway", "mismatch", "legacy", "browser", "connection"]) {
      const p = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
      p.setDefaultTimeout(10000);
      const errors = [];
      p.on("pageerror", e => errors.push(e.message));
      let checkoutRequests = 0, qrRequests = 0, simulateDrop = false;
      await p.route("**/*", route => {
        const target = route.request().url();
        if (target === items[0].imageUrl && process.env.FOOD_TEST_IMAGE)
          return route.fulfill({ path: process.env.FOOD_TEST_IMAGE });
        if (target.includes("checkout.razorpay.com")) checkoutRequests++;
        if (target === image) {
          qrRequests++;
          return route.fulfill({ contentType: "image/svg+xml", body: scenario === "takeaway" ? poster : fixture });
        }
        if (!target.startsWith(site)) return route.abort();
        const name = target.slice(site.length).split("?")[0];
        if (name.startsWith("api/menu/")) {
          if (simulateDrop) return route.fulfill({ status: 503, json: {} });
          return route.fulfill({ json: { categories, items } });
        }
        if (name.startsWith("api/")) return route.abort();
        return route.fulfill({ path: path.resolve("client/dist", name || "index.html") });
      });
      await p.addInitScript(scenario => {
        if (scenario === "browser") return;
        window.calls = [];
        window.foodDevice = {
          upiQr: true,
          status: async () => ({ restaurantId: "fixture", kioskId: "counter", issue: window.issue || null }),
          async payment(action, data) {
            window.calls.push({ action, data });
            if (action === "quote") return {
              subtotal: 100, tax: scenario === "mismatch" ? 5 : 0, packagingCharge: 0,
              discount: 0, total: scenario === "mismatch" ? 105 : 100,
            };
            if (action === "create")
              return { id: "qr_A123", imageUrl: "https://rzp.io/i/fixture", amount: 10000, expiresAt: Date.now() + 180000 };
            if (action === "qr-cancel") return { status: "closed" };
            if (action === "qr-status" && window.paid)
              return { status: "paid", order: { tokenNumber: 42, total: 100, items: [
                { quantity: 1, unitPrice: 100, name: "Chocolate soft serve", id: 1 },
              ] } };
            return { status: "pending" };
          },
        };
        if (scenario === "legacy") sessionStorage.setItem("food-upi-qr", JSON.stringify({
          id: "order_old", checkoutKeyId: "legacy", amount: 10000, expiresAt: Date.now() + 180000,
        }));
      }, scenario);
      if (scenario === "connection") await p.clock.install();
      await p.goto(site);
      if (scenario === "legacy") {
        await p.getByText("Checking payment").waitFor();
        await p.getByText("Cancel payment").click();
        await p.locator(".kiosk-welcome").waitFor();
      } else {
        await p.locator(".kiosk-welcome button").click();
        await p.locator(".kiosk-choice button[lang=en]").click();
        await p.locator(".kiosk-choice .grid button").nth(scenario === "takeaway" ? 1 : 0).click();
        await p.locator(".kiosk-products article button").first().click();
        await p.locator(".detail-actions .kiosk-action").click();
        await p.locator(".menu-cart-summary").click();
        await p.locator(".kiosk-cart .kiosk-action").click();
        const pay = p.locator(".kiosk-review .kiosk-action");
        await pay.waitFor();
        assert.doesNotMatch(await p.locator(".review-totals").innerText(), /tax|packaging|subtotal|discount/i);
        if (scenario === "mismatch") {
          await p.getByText(/Menu prices changed/).waitFor();
          assert(await pay.isDisabled());
        } else if (scenario === "connection") {
          await p.waitForFunction(() => !document.querySelector(".kiosk-review .kiosk-action").disabled);
          simulateDrop = true;
          await p.clock.fastForward(15100);
          await p.waitForTimeout(150);
          assert(await pay.isEnabled(), "one failed refresh must keep the menu");
          simulateDrop = false;
          await p.evaluate(() => { window.issue="Internet offline"; });
          await p.clock.fastForward(2500);
          await p.getByText("Reconnecting to kiosk service…").waitFor();
          assert(await pay.isDisabled());
          await p.evaluate(() => { window.issue=null; });
          await p.clock.fastForward(2500);
          await p.waitForFunction(() => !document.querySelector(".kiosk-review .kiosk-action").disabled);
          assert.match(await p.locator(".review-totals").innerText(), /₹100\.00/);
        } else {
          if (scenario === "capture" && process.env.FOOD_QR_PREVIEWS) {
            await p.waitForTimeout(600);
            await p.screenshot({path:path.join(process.env.FOOD_QR_PREVIEWS, "order.png")});
          }
          await pay.click();
          if (scenario === "browser") {
            await p.locator(".upi-demo").waitFor();
            assert.equal(await p.locator(".upi-scan").count(), 0);
          } else {
            await p.waitForFunction(() => document.querySelector(".upi-frame img")?.naturalWidth > 0);
            // On a 1080 x 1920 kiosk the live QR should stay full size and
            // sit in the upper half, with the heading and cancel button visible.
            const frame = await p.locator(".upi-frame").boundingBox();
            const card = await p.locator(".upi-card").boundingBox();
            assert(frame.width >= 550 && frame.y + frame.height / 2 < 1920 * 0.42);
            assert(card.y > 0 && card.y + card.height <= 1920);
            const imageLayout = await p.locator(".upi-frame img").evaluate(img => {
              const box = img.parentElement.getBoundingClientRect();
              const rect = img.getBoundingClientRect();
              return {
                square: Math.abs(box.height - box.width) < 1,
                inside: rect.top >= box.top && rect.bottom <= box.bottom && rect.width >= box.width - 3,
                fit: getComputedStyle(img).objectFit,
                position: getComputedStyle(img).objectPosition,
              };
            });
            assert.deepEqual(imageLayout, {
              square: true, inside: true, fit: scenario === "takeaway" ? "cover" : "contain", position: "50% 50%",
            });
            assert.equal(await p.locator(".upi-amount").innerText(), "₹100.00");
            assert.equal(await p.locator("iframe, input").count(), 0);
            const data = await p.evaluate(() => window.calls.find(x => x.action === "create").data);
            assert.equal(data.expectedAmount, 10000);
            assert.equal(data.orderType, scenario === "takeaway" ? "takeaway" : "dine_in");
            assert.equal(data.checkoutQr, undefined);
            assert.equal(await p.locator(".kiosk-receipt").count(), 0);
            if (scenario === "capture") {
              if (process.env.FOOD_QR_PREVIEWS) await p.screenshot({path:path.join(process.env.FOOD_QR_PREVIEWS, "qr.png")});
              await p.evaluate(() => { window.paid = true; });
              await p.locator(".kiosk-receipt").waitFor();
              assert.equal(await p.locator(".kiosk-receipt h1").innerText(), "#042");
              assert.equal(await p.evaluate(() => sessionStorage.getItem("food-upi-qr")), null);
            } else {
              await p.getByText("Cancel payment").click();
              await p.locator(".kiosk-review").waitFor();
            }
          }
        }
      }
      assert.equal(checkoutRequests,0);
      assert.equal(qrRequests, ["capture","takeaway"].includes(scenario) ? 1 : 0);
      assert.deepEqual(errors, []);
      await p.close();
      console.log("PASS",scenario);
    }
  } finally {
    await browser.close();
  }
}
test().catch(error => { console.error(error); process.exitCode = 1; });
