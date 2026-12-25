// Correcting a message after sending it: in the TIME Community, a class chat and a private conversation.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, PEOPLE, setUpClass, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const LIVE = { timeout: 15_000 };
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); };
const height = (page, field) => page.locator(field).evaluate((el) => el.offsetHeight);
let classId;

test("an announcement is corrected, and the message box is small again after sending", async () => {
  classId = await setUpClass(ctx);
  const ama = await as(ctx, PEOPLE.ama);
  await ama.goto(`${URL_BASE}/community`);
  const rita = await as(ctx, PEOPLE.registrar);
  await rita.goto(`${URL_BASE}/community`);
  const small = await height(rita, "#chat-input");
  await rita.click(".announce-btn");
  await rita.locator('.room-replying:has-text("every person at TIME gets a notification")').waitFor();
  await rita.fill("#chat-input", "Registration opens on 5 January.\nBring your documents.\nSee you at the office.\nThank you.");
  assert.ok((await height(rita, "#chat-input")) > small, "the box grows with the words");
  await shot(rita, "announcing");
  await rita.click('.room-compose button[type=submit]');
  const mine = rita.locator(".room-msg.mine");
  await mine.waitFor();
  assert.equal(await height(rita, "#chat-input"), small, "and is small again once sent");

  // Something half written is kept while an older message is corrected.
  await rita.fill("#chat-input", "Half written");
  await mine.click();
  await mine.locator('.room-tools button:has-text("Edit")').click();
  assert.match(await rita.inputValue("#chat-input"), /5 January/);
  await shot(rita, "editing");
  await rita.fill("#chat-input", "Registration opens on 4 January.");
  await rita.click('.room-compose button:has-text("Save")');
  await rita.locator('.room-msg.mine:has-text("4 January"):has-text("Edited")').waitFor();
  assert.equal(await rita.inputValue("#chat-input"), "Half written");
  await ama.locator('.room-msg:has-text("4 January"):has-text("Edited")').waitFor(LIVE);
  assert.equal(await ama.locator('.room-tools button:has-text("Edit")').count(), 0, "nobody edits another person's message");
  const notices = await testDb("SELECT DISTINCT body FROM notification WHERE title LIKE 'Announcement from %'");
  assert.deepEqual(notices.map((n) => n.body), ["Registration opens on 4 January."]);

  // After three hours it stays as it is, even on a page that was already open.
  await mine.click();
  await mine.locator('.room-tools button:has-text("Edit")').click();
  await testDb(`UPDATE community_message SET "createdAt" = "createdAt" - interval '181 minutes'`);
  await rita.fill("#chat-input", "Too late");
  await rita.click('.room-compose button:has-text("Save")');
  await rita.locator('.notice.error:has-text("3 hours")').waitFor();
  await rita.reload();
  assert.equal(await rita.locator('.room-tools button:has-text("Edit")').count(), 0);
  await rita.click('.room-info summary[title="About this chat"]');
  await shot(rita, "about");
  await rita.context().close();
  await ama.context().close();
});

test("a class chat message is corrected, and its quote with it; not while the chat is paused", async () => {
  const ama = await as(ctx, PEOPLE.ama);
  await ama.goto(`${URL_BASE}/classroom/${classId}`);
  await ama.fill("#chat-input", "The class is on Friday");
  await ama.click('.room-compose button[type=submit]');
  const msg = ama.locator(".room-msg.mine").first();
  await msg.click();
  await msg.locator('button:has-text("Reply")').click();
  await ama.fill("#chat-input", "Sorry, wrong day");
  await ama.click('.room-compose button[type=submit]');
  await ama.locator('.room-quote:has-text("Friday")').waitFor();
  await msg.click();
  await msg.locator('button:has-text("Edit")').click();
  await ama.fill("#chat-input", "The class is on Saturday");
  await testDb(`UPDATE course_class SET "chatLocked" = true`);
  await ama.locator('.room-closed').waitFor(LIVE);
  await testDb(`UPDATE course_class SET "chatLocked" = false`);
  await ama.locator("#chat-input").waitFor(LIVE);
  await ama.click('.room-compose button:has-text("Save")');
  await ama.locator('.room-quote:has-text("Saturday")').waitFor();
  await ama.context().close();
});

test("a private message is corrected, and the other person sees it", async () => {
  const leo = await as(ctx, PEOPLE.lecturer);
  const [ama] = await testDb(`SELECT id FROM "user" WHERE name = '${PEOPLE.ama.name}'`);
  await leo.goto(`${URL_BASE}/messages/new?to=${ama.id}`);
  await leo.fill("#body", "Your lesson is at 9");
  await leo.click('button:has-text("Send message")');
  await leo.waitForURL(/\/messages\/[^/]+#latest$/);
  await leo.click('.bubble.mine button:has-text("Edit")');
  assert.equal(await leo.inputValue("#reply"), "Your lesson is at 9");
  await leo.fill("#reply", "Your lesson is at 10");
  await shot(leo, "private");
  await leo.click('.composer button:has-text("Save")');
  await leo.locator('.bubble.mine:has-text("lesson is at 10"):has-text("Edited")').waitFor(LIVE);
  assert.equal(await leo.inputValue("#reply"), "");
  const page = await as(ctx, PEOPLE.ama);
  await page.goto(leo.url());
  const seen = page.locator('.bubble:has-text("lesson is at 10"):has-text("Edited")');
  await seen.waitFor();
  assert.equal(await seen.locator("button").count(), 0);
  await page.context().close();
  await leo.context().close();
});
