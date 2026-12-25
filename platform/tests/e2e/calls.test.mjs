// Voice and video calls in a class chat: the staff start them, the class joins, nobody else gets the link.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, PEOPLE, person, setUpClass, signUp, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); };

test("a lecturer calls the class; students join; others cannot", async () => {
  const classId = await setUpClass(ctx);
  const room = `${URL_BASE}/classroom/${classId}`;
  const leo = await as(ctx, PEOPLE.lecturer);
  const ama = await as(ctx, PEOPLE.ama);
  await ama.goto(room);
  assert.equal(await ama.locator('summary[title="Call the class"]').count(), 0, "students cannot start a call");

  await leo.goto(room);
  // The panel's tabs are shown whole, not squeezed.
  await leo.click('summary[title="About this chat"]');
  const tabs = await leo.locator(".room-panel .subnav").evaluate((el) => ({ shown: el.clientHeight, needed: el.scrollHeight }));
  assert.ok(tabs.shown >= 36 && tabs.shown >= tabs.needed - 2, `tabs are ${tabs.shown}px of ${tabs.needed}px`);
  await shot(leo, "room-panel");
  await leo.click('summary[title="About this chat"]');

  await leo.click('summary[title="Call the class"]');
  await shot(leo, "call-menu");
  await leo.click('button:has-text("Video call")');
  await leo.locator('.room-call:has-text("Video call now")').waitFor();
  // Ama's open chat hears of it by itself.
  await ama.locator('.room-call:has-text("Started by Leo Lecturer")').waitFor({ timeout: 15000 });
  await shot(ama, "call-banner");
  const link = await ama.getAttribute(".room-call a", "href");
  assert.match(link, /^https:\/\/meet\.jit\.si\/TIME-Call-[0-9a-f]{32}$/);
  assert.equal(await leo.getAttribute(".room-call a", "href"), link);
  assert.equal(await ama.locator('.room-call button').count(), 0, "students cannot end it");

  const ben = await as(ctx, PEOPLE.ben);
  await ben.goto(`${URL_BASE}/notifications`);
  assert.match(await ben.locator("main").innerText(), /Video call now: QuickBooks/);

  const outsider = await person(ctx);
  await signUp(outsider, { name: "Sia Stranger", email: "sia@example.test", password: "student-password-4" });
  assert.equal((await outsider.request.get(`${URL_BASE}/api/classroom/${classId}`)).status(), 403);

  await leo.click('.room-call button:has-text("End")');
  await leo.locator('summary[title="Call the class"]').waitFor();
  await ama.locator(".room-call").waitFor({ state: "detached", timeout: 15000 });

  // A voice call gets a new room, with cameras off.
  await leo.click('summary[title="Call the class"]');
  await leo.click('button:has-text("Voice call")');
  await leo.locator('.room-call:has-text("Voice call now")').waitFor();
  const voice = await leo.getAttribute(".room-call a", "href");
  assert.match(voice, /#config\.startAudioOnly=true/);
  assert.notEqual(voice.split("#")[0], link);
  assert.deepEqual([...leo.problems, ...ama.problems], []);
});

test("two people call each other from their chat or a profile; nobody else sees it", async () => {
  const ama = await as(ctx, PEOPLE.ama);
  const ben = await as(ctx, PEOPLE.ben);
  const [{ id: benId }] = await testDb('SELECT id FROM "user" WHERE email = $1', [PEOPLE.ben.email]);
  const [{ id: amaId }] = await testDb('SELECT id FROM "user" WHERE email = $1', [PEOPLE.ama.email]);
  await ama.goto(`${URL_BASE}/people/${benId}`);
  await shot(ama, "profile-call");
  await submit(ama, 'button:has-text("Voice call")');
  await ama.waitForURL(/\/messages\/[^/]+$/);
  await ama.locator('.room-call:has-text("Voice call now")').waitFor();
  const chat = ama.url();
  const link = await ama.getAttribute(".room-call a", "href");

  await ben.goto(`${URL_BASE}/notifications`);
  assert.match(await ben.locator("main").innerText(), /Voice call from Ama Kollie/);
  await ben.goto(chat);
  await ben.locator('.room-call:has-text("Started by Ama Kollie")').waitFor();
  await shot(ben, "private-call");
  assert.equal(await ben.getAttribute(".room-call a", "href"), link);
  // Either may end it; the other's open chat follows by itself.
  await ben.click('.room-call button:has-text("End")');
  await ama.locator(".room-call").waitFor({ state: "detached", timeout: 20000 });
  await ama.click('summary[title="Call Ben Dolo"]');
  await shot(ama, "private-call-menu");
  await ama.click('button:has-text("Video call")');
  await ben.locator('.room-call:has-text("Video call now")').waitFor({ timeout: 20000 });
  await ama.click('.room-call button:has-text("End")');
  await ama.locator('summary[title="Call Ben Dolo"]').waitFor();

  const leo = await as(ctx, PEOPLE.lecturer);
  assert.equal((await leo.goto(chat)).status(), 404, "a private chat and its calls are closed to others");
  assert.equal((await testDb("SELECT count(*)::int AS n FROM audit_log WHERE action LIKE 'class_call%' AND summary LIKE '%Ama%'"))[0].n, 0);

  // Nobody can call someone who blocked them.
  await testDb('INSERT INTO user_block ("blockerId", "blockedId") VALUES ($1, $2)', [benId, amaId]);
  await ama.goto(chat);
  assert.equal(await ama.locator('summary[title="Call Ben Dolo"]').count(), 0);
  await ama.goto(`${URL_BASE}/people/${benId}`);
  assert.equal(await ama.locator('button:has-text("Voice call")').count(), 0);
  assert.deepEqual([...ama.problems, ...ben.problems], []);
});
