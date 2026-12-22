// Run from the repository root after npm run build. Set FOOD_PLAYWRIGHT to a local Playwright module if needed.
// The site and device are intercepted fixtures. No gateway or printer is contacted.
const path = require("node:path"),
  assert = require("node:assert/strict");
const { chromium } = require(process.env.FOOD_PLAYWRIGHT || "playwright");
const { fallbackItems: items, fallbackCategories: categories } = require(
  path.resolve("client/src/data/fallbackMenu.ts"),
);
const user = {
  id: 5,
  role: "super_admin",
  email: "test@example.invalid",
  name: "QA",
};
const brand = {
  name: "Garden Café",
  kioskHeading: "Fresh meals",
  kioskDescription: "Made to order",
  kioskName: "Counter 3",
  branch: "North",
  sessionSeconds: 30,
  idleTimeoutSeconds: 15,
  idleMediaMode: "images",
  logoUrl: "/menu/display/logo",
  idleImageUrls: ["/menu/display/a", "/menu/display/b"],
};
const client = {
  id: "client1",
  ...brand,
  isActive: true,
  projects: [
    {
      id: "project1",
      name: "Cafe",
      restaurantId: "client1",
      isActive: true,
      _count: { kiosks: 0 },
    },
  ],
  users: [],
  _count: { menuItems: 8 },
};
const url = "http://127.0.0.1:57941/foodkiosk/";
let p,
  reg,
  clientChange,
  errors = [],
  menu = [];
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--disable-gpu", "--disable-background-timer-throttling"],
  });
  try {
    async function open(admin) {
      p = await browser.newPage({
        viewport: admin
          ? { width: 1380, height: 856 }
          : { width: 1080, height: 1920 },
        deviceScaleFactor: 0.6,
      });
      p.setDefaultTimeout(7000);
      p.on("pageerror", (e) => errors.push(e.message));
      if (!admin) await p.clock.install();
      await p.addInitScript(
        ({ admin, user }) => {
          if (admin) {
            localStorage.setItem("food-kiosk-user", JSON.stringify(user));
            localStorage.setItem("food-kiosk-token", "local-test");
          } else
            window.foodDevice = {
              upiQr: true,
              status: async () => ({
                issue: null,
                restaurantId: "client1",
                kioskId: "kiosk1",
              }),
            };
        },
        { admin, user },
      );
      await p.route("**/*", (r) => {
        const target = r.request().url();
        if (!target.startsWith(url)) return r.abort();
        const name = target.slice(url.length).split("?")[0],
          m = r.request().method();
        if (!name.startsWith("api/"))
          return r.fulfill({
            path: path.resolve(
              "client/dist",
              name.includes(".") ? name : "index.html",
            ),
          });
        const api = name.slice(4);
        if (api.startsWith("menu/display/"))
          return r.fulfill({
            path: path.resolve("client/dist/aarya-innovtech-logo.jpeg"),
          });
        const data = {
          health: { ok: true, service: "food-kiosk-api" },
          "auth/me": { user },
          "super-admin/restaurants": {
            restaurants: [client],
            trend: [],
            revenue: 0,
          },
          devices: {
            devices: [
              {
                id: "kiosk1",
                restaurantId: "client1",
                restaurant: { name: "Garden Café" },
                name: "North",
                number: 1,
                kioskCode: "SHOP-1",
                status: "Online",
                enabled: true,
                setupExpires: new Date(0).toISOString(),
              },
            ],
          },
          "devices/display": brand,
          "admin/settings": {
            settings: {
              restaurantId: "client1",
              restaurantName: "Garden Café",
            },
          },
          "admin/menu/items": { items },
          "menu/items": { items: items.slice(0, 2) },
          "menu/categories": { categories: categories.slice(0, 1), brand },
        };
        if (api.startsWith("menu/")) menu.push(target);
        if (m === "PUT" && api === "devices/display") {
          clientChange = r.request().postDataJSON();
          return r.fulfill({ status: 204 });
        }
        if (m === "PATCH" && api === "devices/kiosk1") {
          reg = r.request().postDataJSON();
          return r.fulfill({ status: 204 });
        }
        if (m === "POST" && (api === "devices/register" || api === "devices/kiosk1/setup")) {
          reg = r.request().postDataJSON();
          return r.fulfill({
            json: {
              kioskCode: reg.kioskCode,
              expiresAt: new Date(Date.now() + 86400000).toISOString(),
            },
          });
        }
        if (m === "POST" && api === "devices/images") {
          assert.match(
            r.request().postDataJSON().image,
            /^data:image\/webp;base64,/,
          );
          return r.fulfill({ json: { url: "/menu/display/new" } });
        }
        if (m === "PUT" && api.startsWith("super-admin/restaurants/")) {
          clientChange = r.request().postDataJSON();
          const admin = clientChange.admin;
          if (admin && !admin.id)
            client.users.push({ id: 20, email: admin.email, name: admin.name });
          return r.fulfill({ json: { passwordSaved: !!admin?.password } });
        }
        return r.fulfill({ json: data[api] || {} });
      });
      await p.goto(url + (admin ? "admin#kiosks" : ""));
    }
    await open(true);
    const button = (text) => p.getByRole("button", { name: text, exact: true });
    await button("Assign Kiosk").click();
    await p.locator("dialog select").first().selectOption("client1");
    await p.locator("select[name=project]").selectOption("project1");
    await p.locator("input[name=name]").fill("Pickup");
    await p.locator("input[name=kioskCode]").fill("CAFE-12");
    await p.locator("select[name=productScope]").selectOption("selected");
    await p.locator(".profile-products input").first().check();

    const adminCode = p.getByLabel("Kiosk Passcode");
    await adminCode.fill("123");
    await button("Register kiosk").click();
    assert.equal(await adminCode.evaluate(field => field.validity.valid), false);
    await adminCode.fill("0123456789");
    await button("Register kiosk").click();
    await p.locator("dialog").waitFor({state:"hidden"});
    assert.deepEqual(reg.productIds, [items[0].id]);
    assert.equal(reg.allProducts, false);
    assert.equal(reg.kioskCode, "CAFE-12");
    assert.equal(reg.passcode, "0123456789");
    assert.equal(await p.getByText("Copy key").count(), 0);
    await button("Service").first().click();
    await p.getByText("Setup passcode expired", { exact: true }).waitFor();
    await button("Reconnect Mini PC").click();
    assert.equal(await p.getByLabel("Kiosk ID").isEditable(), false);
    await adminCode.fill("0123456789");
    await button("Renew setup").click();
    await p.getByText(/Setup ready for SHOP-1 until/).waitFor();
    assert.deepEqual(reg, { kioskCode: "SHOP-1", passcode: "0123456789" });
    assert.equal(await p.getByText("0123456789").count(), 0);
    await button("Dismiss").click();
    console.log("PASS expired setup reissued for the same kiosk ID and passcode");
    await button("Service").first().click();
    await button("Set ID and passcode").click();
    assert.equal(await p.getByLabel("Kiosk ID").inputValue(), "SHOP-1");
    await p.getByLabel("Kiosk ID").fill("COUNTER-02");
    await adminCode.fill("0234567888");
    await button("Save ID and passcode").click();
    await p.locator("dialog").waitFor({state:"hidden"});
    assert.deepEqual(reg, { kioskCode: "COUNTER-02", passcode: "0234567888" });
    await p.goto(url + "admin#clients");
    await p.reload();
    await button("Edit Garden Café").click();
    await p.locator("input[name=sessionSeconds]").fill("88");
    await p
      .locator("input[aria-label='Shop logo']")
      .setInputFiles(path.resolve("client/dist/aarya-innovtech-logo.jpeg"));
    await p.waitForFunction(
      () =>
        document.querySelector("input[name=logoUrl]")?.value ===
        "/menu/display/new",
    );
    await button("Save changes").click();
    await p.locator("dialog").waitFor({ state: "hidden" });
    assert.equal(clientChange.sessionSeconds, 88);
    assert.equal(clientChange.logoUrl, "/menu/display/new");
    assert.equal(clientChange.admin, undefined);
    console.log(
      "PASS Super Admin registration, assignment, logo upload, idle settings",
    );
    const dialog = p.locator("dialog[open]");
    const field = (name) => dialog.locator("input[name=" + name + "]");
    await button("Create login").click();
    await field("admin").fill("Manager");
    await field("email").fill("Manager@Example.invalid");
    await field("password").fill("example-one");
    await field("confirmPassword").fill("example-two");
    await dialog.getByRole("button", { name: "Create login" }).click();
    await dialog.getByText("Admin passwords do not match.").waitFor();
    await field("confirmPassword").fill("example-one");
    await dialog.getByRole("button", { name: "Create login" }).click();
    await button("Set password").waitFor();
    assert.deepEqual(clientChange, {
      admin: { name: "Manager", email: "manager@example.invalid", password: "example-one" },
    });
    await button("Set password").click();
    assert.equal(await field("password").inputValue(), "");
    assert.equal(await field("email").isEditable(), false);
    assert.equal(await field("sessionSeconds").count(), 0);
    await field("password").fill("example-two");
    await field("confirmPassword").fill("example-two");
    await button("Save password").click();
    await dialog.waitFor({ state: "hidden" });
    assert.deepEqual(clientChange, { admin: { id: 20, password: "example-two" } });
    await button("Edit Garden Café").click();
    await button("Save changes").click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(clientChange.admin.password, undefined);
    console.log("PASS client admin creation, password confirmation, isolated reset and profile edit");
    await p.close();
    user.role = "admin";
    await open(true);
    await p.getByText("Kiosks", { exact: true }).first().click();
    await button("Shop branding & inactivity").click();
    await p.locator("input[name=sessionSeconds]").fill("54");
    await button("Save changes").click();
    await p.locator("dialog").waitFor({ state: "hidden" });
    assert.equal(clientChange.sessionSeconds, 54);
    await button("Edit kiosk").click();
    await p.locator("input[name=name]").fill("Dessert station");
    await p.locator("select[name=productScope]").selectOption("selected");
    await p.locator(".profile-products input").last().check();
    await button("Save changes").click();
    await p.locator("dialog").waitFor({ state: "hidden" });
    assert.equal(reg.name, "Dessert station");
    assert.deepEqual(reg.productIds, [items.at(-1).id]);
    assert.equal(reg.enabled, undefined);
    await p.close();
    console.log(
      "PASS restaurant admin shop profile, inactivity and device products",
    );
    await open(false);
    await p.locator('.kiosk-welcome img[src*="display/logo"]').waitFor();
    assert.ok(menu.every((s) => s.includes("kioskId=kiosk1")));
    await p.clock.fastForward(16000);
    await p.locator('main > button[aria-label="Tap to Order"]').waitFor();
    await p.locator('main > button[aria-label="Tap to Order"]').click();
    await p.locator(".kiosk-choice button[lang=en]").click();
    await p.locator(".kiosk-choice .grid button").first().click();
    await p.locator(".kiosk-products article").first().waitFor();
    assert.equal(await p.locator(".kiosk-products article").count(), 2);
    assert.equal(await p.locator("main > header, .shop-bar").count(), 0);
    assert.equal(
      await p.locator(".kiosk-menu").evaluate((el) => el.offsetTop),
      0,
    );
    await p.locator(".kiosk-products article button").first().click();
    await p.locator(".detail-actions .kiosk-action").click();
    await p.locator(".menu-cart-summary").waitFor();
    await p.clock.fastForward(21000);
    assert.equal(await p.locator(".shop-timeout,dialog[open]").count(), 0);
    await p.locator(".menu-cart-summary").waitFor();
    await p.clock.fastForward(11000);
    await p.locator(".kiosk-welcome").waitFor();
    await p.locator(".kiosk-welcome button").click();
    await p.locator(".kiosk-choice button[lang=en]").click();
    await p.locator(".kiosk-choice .grid button").first().click();
    await p.locator(".kiosk-products article").first().waitFor();
    assert.equal(await p.locator(".menu-cart-summary").count(), 0);

    assert.deepEqual(errors, []);
    console.log(
      "PASS kiosk-scoped menu, shop identity, slideshow, original menu and inactivity clears cart across background refreshes",
    );
    await p.close();
    p = await browser.newPage({ viewport: { width: 740, height: 830 } });
    p.setDefaultTimeout(4000);
    await p.addInitScript(() => {
      window.pairing = {
        save: async (data) => {
          window.saved = data;
          window.submissions = (window.submissions || 0) + 1;
          if (window.submissions === 1) return { error: "Expired password" };
          return { saved: true };
        },
      };
    });
    await p.goto(
      require("node:url").pathToFileURL(
        path.resolve("windows-agent/desktop/setup.html"),
      ).href,
    );
    assert.deepEqual(await p.locator("form input, form select, form textarea").evaluateAll(
      fields => fields.map(field => field.name)), ["kioskCode", "passcode"]);
    assert.equal(await p.locator("button").count(), 1);
    const id = p.getByLabel("Kiosk ID");
    const password = p.getByLabel("Kiosk Passcode");
    const submit = p.getByRole("button", {name:"Connect kiosk"});
    assert.equal(await password.getAttribute("type"), "password");
    await id.fill("counter-01");
    await password.fill("123");
    await submit.click();
    assert.equal(await p.evaluate(() => window.saved), undefined);
    await password.fill("1234567890");
    await submit.click();
    await p.getByText("Expired password").waitFor();
    assert.equal(await id.inputValue(), "counter-01");
    await password.fill("0123456789");
    await password.press("Enter");
    await p.getByText("Starting kiosk…").waitFor();
    assert.deepEqual(await p.evaluate(() => window.saved), {
      kioskCode: "COUNTER-01", passcode: "0123456789",
    });
    assert.equal(await password.inputValue(), "");
    assert.equal(await p.evaluate(() => window.submissions), 2);
    console.log("PASS ID and password only, validation, retry and pairing");
  } catch (e) {
    console.error(e, errors);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
