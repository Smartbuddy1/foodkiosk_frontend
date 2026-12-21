// Run after npm run build with Playwright and Chrome. Intercepts all network and printer calls.
const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require(process.env.FOOD_PLAYWRIGHT || "playwright");
const url = "http://127.0.0.1:57941/foodkiosk/";
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--disable-gpu"],
  });
  try {
    for (const [width, height, language, issue, qty, reduce] of [
      [1080, 1920, "English", null, 2, false],
      [720, 1280, "Marathi", null, 32, false],
      [390, 844, "Hindi", null, 1, true],
      [1366, 768, "English", null, 25, false],
      [1080, 1920, "English", "Printer issue", 1, false],
    ]) {
      const p = await browser.newPage({
        viewport: { width, height },
        deviceScaleFactor: 0.65,
        reducedMotion: reduce ? "reduce" : "no-preference",
      });
      p.setDefaultTimeout(5500);
      await p.clock.install();
      await p.route("**/*", (r) => {
        const target = r.request().url();
        if (!target.startsWith(url)) return r.abort();
        const name = target.slice(url.length).split("?")[0];
        if (name.startsWith("api/menu/"))
          return r.fulfill({ json: { categories: [], items: [] } });
        if (name.startsWith("api/")) return r.abort();
        return r.fulfill({
          path: path.resolve("client/dist", name || "index.html"),
        });
      });
      await p.addInitScript(
        ({ language, issue, qty }) => {
          sessionStorage.setItem("food-order-language", language);
          sessionStorage.setItem(
            "food-upi-qr",
            JSON.stringify({
              id: "qr_test",
              expiresAt: Date.now() + 180000,
              imageUrl: "data:,",
              amount: 15000 * qty,
            }),
          );
          const items = Array.from({ length: qty }, (_, i) => ({
            id: i + 1,
            quantity: 1,
            unitPrice: 150,
            name:
              i % 2 ? "Sea Salt Fries" : "Smoked Paneer & Pepper Craft Wrap",
          }));
          window.foodDevice = {
            upiQr: true,
            status: async () => ({ restaurantId: "fixture", issue }),
            payment: async (action) => {
              if (action !== "qr-status") throw Error("Expected status");
              return {
                status: "paid",
                order: { id: 123, tokenNumber: 42, total: 150 * qty, items },
              };
            },
          };
        },
        { language, issue, qty },
      );
      await p.goto(url);
      await p.locator(".token-pickup").waitFor();
      await p.waitForTimeout(450);
      assert.equal(await p.locator(".kiosk-receipt h1").textContent(), "#042");
      if (issue) {
        assert.match(
          await p.locator(".token-pickup").innerText(),
          /staff member/,
        );
        assert.equal(await p.locator(".pickup-printer").count(), 0);
      } else {
        assert.equal(
          await p.locator(".pickup-slip text").textContent(),
          "#042",
        );
        assert.equal(
          await p.locator(".token-pickup strong").innerText(),
          {
            English: "Collect your token",
            Marathi: "तुमचे टोकन घ्या",
            Hindi: "अपना टोकन लें",
          }[language],
        );
        const animation = await p.locator(".pickup-slip").evaluate((el) => {
          const a = el.getAnimations()[0];
          if (!a) return false;
          a.pause();
          a.currentTime = 0;
          const start = el.getBoundingClientRect().top;
          a.currentTime = 1550;
          return el.getBoundingClientRect().top > start + 10;
        });
        assert.equal(animation, !reduce);
      }
      const bounds = await p.evaluate(() =>
        [
          ".kiosk-receipt h1",
          ".token-pickup",
          ".receipt-items",
          ".kiosk-receipt button",
          "[role=timer]",
        ].map((sel) => {
          const el = document.querySelector(sel),
            b = el.getBoundingClientRect();
          return [b.top, b.bottom, el.scrollWidth - el.clientWidth];
        }),
      );
      for (const [start, end, overflow] of bounds)
        assert.ok(
          start >= -1 && end <= height + 1 && end > start && overflow < 2,
          JSON.stringify(bounds),
        );
      if (process.env.KIOSK_SHOTS)
        await p.screenshot({
          path: path.join(
            process.env.KIOSK_SHOTS,
            "pickup-" + width + (issue ? "-issue" : "") + ".png",
          ),
        });
      if (width === 1080 && !issue) await p.clock.fastForward(16000);
      else await p.locator(".kiosk-receipt button").click();
      await p.locator(".kiosk-welcome").waitFor();
      await p.close();
      console.log(
        "PASS",
        width,
        height,
        language,
        issue || "pickup",
        reduce ? "static" : "",
      );
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
