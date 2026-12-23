import { test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, PEOPLE, URL_BASE, signIn, signUp, useApp, person } from "./helpers.mjs";

// Inside the Android app the platform looks like a phone app: a tab bar at the bottom, a "More"
// sheet for the rest of the menu, and no website footer. In a browser nothing changes.
const ctx = useApp();
const APP_UA = "Mozilla/5.0 (Linux; Android 14; Phone) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 TIMELearningApp/1.0.3";

// Screenshots only when someone asks to look at them (SHOT_DIR=...).
const shot = (page, name) => process.env.SHOT_DIR ? page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }) : null;

async function phone(app) {
  const context = await ctx.browser.newContext({ viewport: { width: 390, height: 844 }, ...(app ? { userAgent: APP_UA } : {}) });
  const page = await context.newPage();
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && /Content.Security.Policy|Refused to|hydrat/i.test(m.text())) page.problems.push(m.text()); });
  return page;
}

test("in the app, sign-in has no website links and no footer", async () => {
  const page = await phone(true);
  await page.goto(`${URL_BASE}/sign-in`);
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("app")), true);
  for (const hidden of [".site-footer", ".nav-public", ".auth-back", ".get-app"]) {
    assert.equal(await page.locator(hidden).isVisible(), false, `${hidden} is hidden`);
  }
  assert.equal(await page.locator("#email").isVisible(), true);
  assert.equal(await page.locator(".site-header").isVisible(), false, "the sign-in screen has its own logo");
  assert.equal(await page.locator(".auth-logo").isVisible(), true);
  await page.click('button[aria-label="Show password"]');
  assert.equal(await page.getAttribute("#password", "type"), "text");
  await page.click('button[aria-label="Hide password"]');
  assert.equal(await page.getAttribute("#password", "type"), "password");
  await shot(page, "app-sign-in");
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

test("in the app, a student gets a tab bar and a More sheet", async () => {
  const page = await phone(true);
  await signUp(page, PEOPLE.ama);
  await page.goto(`${URL_BASE}/dashboard`);
  const tabs = page.locator(".app-tabs");
  assert.equal(await tabs.isVisible(), true);
  assert.equal(await page.locator(".navbar").isVisible(), false);
  assert.equal(await page.locator(".site-footer").isVisible(), false);
  assert.deepEqual((await tabs.locator(".app-tab-label").allInnerTexts()).map((t) => t.trim()), ["Home", "Classes", "Messages", "Alerts", "More"]);
  assert.equal(await tabs.locator('a[aria-current="page"] .app-tab-label').innerText(), "Home");
  await shot(page, "app-home");

  await tabs.locator("button").click();
  const sheet = page.locator("#app-more");
  assert.equal(await sheet.isVisible(), true);
  const labels = await sheet.locator("li a span:not(.count)").allInnerTexts();
  for (const l of ["Fees", "Certificates", "Help", "Community", "Your account", "Privacy", "Delete your account"]) assert.ok(labels.includes(l), `More lists ${l}`);
  await shot(page, "app-more");

  await sheet.locator('a:has-text("Fees")').click();
  await page.waitForURL("**/fees");
  await sheet.waitFor({ state: "hidden" }); // the sheet closes after choosing
  assert.equal(await tabs.locator('button[aria-current="page"]').count(), 1, "More is marked while on a page from it");

  await tabs.locator('a:has-text("Messages")').click();
  await page.waitForURL("**/messages");
  assert.equal(await tabs.locator('a[aria-current="page"] .app-tab-label').innerText(), "Messages");
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

test("an administrator's tabs lead to Administration", async () => {
  const page = await phone(true);
  await signIn(page, ADMIN);
  await page.goto(`${URL_BASE}/dashboard`);
  assert.deepEqual((await page.locator(".app-tabs .app-tab-label").allInnerTexts()).map((t) => t.trim()), ["Home", "Admin", "Messages", "Alerts", "More"]);
  await page.context().close();
});

test("in a normal browser nothing changes", async () => {
  const page = await phone(false);
  await signIn(page, PEOPLE.ama);
  await page.goto(`${URL_BASE}/dashboard`);
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("app")), false);
  assert.equal(await page.locator(".app-tabs").isVisible(), false);
  assert.equal(await page.locator(".navbar").isVisible(), true);
  assert.equal(await page.locator(".site-footer").isVisible(), true);
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

test("a wrong address shows a friendly page", async () => {
  const page = await person(ctx);
  await page.goto(`${URL_BASE}/no-such-page`);
  await page.locator('h1:has-text("Page not found")').waitFor();
  await page.context().close();
});
