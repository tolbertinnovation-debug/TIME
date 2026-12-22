// Chats like a phone's messaging app: finding people by photo and name, starting a chat from the
// list, and messages written with no connection going once it returns.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, PEOPLE, setUpClass, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const APP_UA = "Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile TIMELearningApp/1.0.3";
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); };
const sent = (body) => testDb("SELECT count(*)::int AS n FROM conversation_message WHERE body = $1", [body]).then(([r]) => r.n);

async function inApp(creds) {
  const page = await as(ctx, creds);
  await page.addInitScript((ua) => Object.defineProperty(navigator, "userAgent", { get: () => ua }), APP_UA);
  return page;
}

test("set-up: a class with two students", async () => { await setUpClass(ctx); });

test("a student finds a person in the list and chats with them", async () => {
  const ama = await inApp(PEOPLE.ama);
  await ama.goto(`${URL_BASE}/messages`);
  await ama.click('.segmented button:has-text("People")');
  await ama.fill("#chat-search", "Ben");
  await shot(ama, "people");
  await ama.click('.people-list a:has-text("Ben Dolo")');
  await ama.waitForURL(/\/messages\/with\//);
  assert.equal(await ama.locator(".app-tabs").isVisible(), false, "an open chat fills the screen");
  assert.equal((await testDb("SELECT count(*)::int AS n FROM conversation"))[0].n, 0, "nothing is made until a message is sent");
  await ama.fill("#reply", "Hi Ben, are you coming on Saturday?");
  await ama.click(".composer .send");
  await ama.waitForURL(/\/messages\/(?!with)[^/]+#latest$/);
  await ama.locator('.bubble.mine:has-text("coming on Saturday")').waitFor();
  assert.equal(await ama.locator(".day").innerText(), "Today");

  const ben = await inApp(PEOPLE.ben);
  await ben.goto(`${URL_BASE}/messages`);
  await shot(ben, "chats");
  await ben.click('.inbox a:has-text("Ama Kollie")');
  await ben.fill("#reply", "Yes, see you there.");
  await ben.click(".composer .send");
  await ama.locator('.bubble:not(.mine):has-text("see you there")').waitFor({ timeout: 20_000 });
  await shot(ama, "conversation");
  assert.deepEqual([...ama.problems, ...ben.problems], []);
  await ben.context().close();

  // With no connection the message waits, and is sent once when the connection is back.
  await ama.context().setOffline(true);
  await ama.fill("#reply", "I will bring the notes.");
  await ama.click(".composer .send");
  await ama.locator('.bubble.waiting:has-text("bring the notes")').waitFor();
  await ama.locator(".offline-bar").waitFor({ timeout: 20_000 });
  await shot(ama, "offline");
  assert.equal(await sent("I will bring the notes."), 0);
  await ama.context().setOffline(false);
  await ama.locator('.bubble.mine:not(.waiting):has-text("bring the notes")').waitFor({ timeout: 30_000 });
  assert.equal(await sent("I will bring the notes."), 1);
  assert.equal(await ama.locator('.bubble:has-text("bring the notes")').count(), 1);
  await ama.context().close();
});

test("the same message sent twice is posted once, and the rules still apply", async () => {
  const ama = await as(ctx, PEOPLE.ama);
  await ama.goto(`${URL_BASE}/messages`);
  const [ben] = await testDb('SELECT id FROM "user" WHERE email = $1', [PEOPLE.ben.email]);
  const [dean] = await testDb('SELECT id FROM "user" WHERE email = $1', [PEOPLE.dean.email]);
  const post = (data, headers) => ama.request.post(`${URL_BASE}/api/messages`, { data, headers });
  const data = { clientId: "11111111-2222-3333-4444-555555555555", toUserId: ben.id, body: "Only once" };
  assert.equal((await post(data)).status(), 200);
  assert.equal((await post(data)).status(), 200);
  assert.equal(await sent("Only once"), 1);
  assert.equal((await post({ ...data, clientId: "aaaaaaaa-bbbb", toUserId: dean.id })).status(), 403);
  assert.equal((await post(data, { origin: "https://example.com" })).status(), 403);
  await ama.context().close();
});

test("home and chats open with no connection, and signing out removes them from the phone", async () => {
  const ben = await as(ctx, PEOPLE.ben);
  await ben.goto(`${URL_BASE}/dashboard`);
  await ben.evaluate(() => navigator.serviceWorker.ready);
  await ben.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await ben.goto(`${URL_BASE}/dashboard`);
  const kept = (path) => ben.waitForFunction(async (p) => Boolean(await (await caches.open("time-app-v1")).match(p)), path);
  await kept("/dashboard");
  // Reached by tapping, with no full page load.
  await ben.locator('a[href="/messages"]:visible').first().click();
  await ben.waitForURL("**/messages");
  await kept("/messages");
  await ben.locator('.inbox a:has-text("Ama Kollie")').click();
  await ben.waitForURL(/\/messages\/[^/]+/);
  await kept(new URL(ben.url()).pathname);
  const chat = ben.url();

  await ben.context().setOffline(true);
  await ben.goto(chat);
  await ben.locator('.bubble:has-text("coming on Saturday")').waitFor();
  await ben.goto(`${URL_BASE}/messages`);
  assert.equal(await ben.locator("h1").innerText(), "Messages");
  await ben.context().setOffline(false);

  await ben.goto(`${URL_BASE}/fees`);
  assert.equal(await ben.evaluate(async () => Boolean(await (await caches.open("time-app-v1")).match("/fees"))), false, "fees are never kept");
  await ben.goto(`${URL_BASE}/dashboard`);
  await ben.click('button:has-text("Sign out")');
  await ben.waitForURL("**/sign-in");
  await ben.waitForFunction(async () => (await (await caches.open("time-app-v1")).keys()).length === 0);
  await ben.context().close();
});
