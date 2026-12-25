// Voice and video calls in a class chat: the staff start them, the class joins, nobody else gets the link.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, PEOPLE, person, setUpClass, signUp, URL_BASE, useApp } from "./helpers.mjs";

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
  assert.match(link, /^https:\/\/meet\.jit\.si\/TIME-Class-[0-9a-f]{32}$/);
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
