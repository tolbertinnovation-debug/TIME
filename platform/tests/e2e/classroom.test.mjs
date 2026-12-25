// Class chat: one live room per class for its students and staff.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, DESK, PEOPLE, setUpClass, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const LIVE = { timeout: 15_000 };

test("students and their lecturer talk live in the class chat; the lecturer pins, pauses and removes", async () => {
  const classId = await setUpClass(ctx);

  // Ama opens the room from her class page and says hello.
  const ama = await as(ctx, PEOPLE.ama, DESK);
  await ama.goto(`${URL_BASE}/learn/${classId}`);
  await ama.click('.hero a:has-text("Class chat")');
  await ama.waitForURL(`${URL_BASE}/classroom/${classId}`);
  await ama.locator('.room-empty:has-text("Welcome to the class chat")').waitFor();
  await ama.fill("#chat-input", "Hello everyone! Is the practical this Saturday?");
  await ama.press("#chat-input", "Enter");
  await ama.locator('.room-msg.mine:has-text("Is the practical this Saturday?")').waitFor();
  assert.equal(await ama.inputValue("#chat-input"), "");

  // The lecturer sees one new message on his class page, and answers it.
  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.goto(`${URL_BASE}/teach/${classId}`);
  assert.match(await leo.locator('.hero a:has-text("Class chat") .count').textContent(), /^1\s*new$/);
  await leo.click('.hero a:has-text("Class chat")');
  const amasMessage = leo.locator('.room-msg:has-text("Is the practical this Saturday?")');
  await amasMessage.hover();
  await amasMessage.locator('.room-tools button:has-text("Reply")').click();
  await leo.locator('.room-replying:has-text("Replying to Ama Kollie")').waitFor();
  await leo.fill("#chat-input", "Yes, 10 o'clock at the campus. Bring your notebook.");
  await leo.click('.room-compose button[type=submit]');
  const leosMessage = leo.locator(`.room-msg.mine:has-text("Bring your notebook")`);
  await leosMessage.locator('.room-quote:has-text("Is the practical")').waitFor();

  // Ama's open room shows the answer without reloading, marked as the lecturer's.
  await ama.locator('.room-msg.staff:has-text("Bring your notebook") .room-badge:has-text("Lecturer")').waitFor(LIVE);

  // Pinned for everyone.
  await leosMessage.hover();
  await leosMessage.locator('.room-tools button:has-text("Pin")').click();
  await ama.locator('.room-pin:has-text("Bring your notebook")').waitFor(LIVE);
  assert.equal(await ama.locator(".room-lock").count(), 0, "students cannot pause the chat");

  // Paused during an exam: students can read but not write.
  await leo.click('.room-info summary[title="About this chat"]');
  await leo.check(".room-lock input");
  await ama.locator('.room-closed:has-text("Only staff can write")').waitFor(LIVE);
  assert.equal(await ama.locator("#chat-input").count(), 0);
  await leo.click('.room-info summary[title="About this chat"]');
  await leo.click('.room-paused button:has-text("Let everyone write")');
  await leo.locator(".room-paused").waitFor({ state: "detached" });
  await ama.locator("#chat-input").waitFor(LIVE);

  // A classmate shares a link; it opens as a link, without the full stop.
  const ben = await as(ctx, PEOPLE.ben, DESK);
  await ben.goto(`${URL_BASE}/classroom/${classId}`);
  await ben.fill("#chat-input", "My notes are at https://example.com/notes.");
  await ben.press("#chat-input", "Enter");
  assert.equal(await ben.locator('.room-msg.mine a').getAttribute("href"), "https://example.com/notes");

  // The lecturer removes a message; it disappears for everyone.
  const bensMessage = leo.locator('.room-msg:has-text("My notes are at")');
  await bensMessage.waitFor(LIVE);
  leo.once("dialog", (d) => d.accept());
  await bensMessage.hover();
  await bensMessage.locator('.room-tools button:has-text("Remove")').click();
  await ama.locator('.room-removed:has-text("This message was removed.")').waitFor(LIVE);
  assert.equal(await ama.locator('.room-msg:has-text("My notes are at")').count(), 0);

  assert.deepEqual([...ama.problems, ...leo.problems, ...ben.problems], []);
  for (const p of [ama, leo, ben]) await p.context().close();
});

test("new messages show on the home page, and nobody outside the class can enter", async () => {
  const ben = await as(ctx, PEOPLE.ben, DESK);
  await ben.goto(`${URL_BASE}/dashboard`);
  await ben.locator(".agenda-chat").waitFor();
  const classUrl = await ben.locator(".agenda-chat").getAttribute("href");
  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.goto(`${URL_BASE}${classUrl}`);
  await leo.fill("#chat-input", "Reminder: quiz opens tomorrow.");
  await leo.press("#chat-input", "Enter");
  await leo.locator('.room-msg.mine:has-text("quiz opens tomorrow")').waitFor();
  await ben.reload();
  assert.match(await ben.locator(".agenda-chat .count").textContent(), /^1\s*new$/);
  await leo.context().close();
  await ben.context().close();

  const rita = await as(ctx, PEOPLE.registrar, DESK);
  assert.equal((await rita.goto(`${URL_BASE}${classUrl}`)).status(), 404);
  const api = await rita.request.get(`${URL_BASE}/api${classUrl}`);
  assert.equal(api.status(), 403);
  await rita.context().close();
});

test("everyone in the class receives a chat message, even with the room closed", async () => {
  const ben = await as(ctx, PEOPLE.ben, DESK);
  await ben.goto(`${URL_BASE}/dashboard`);
  const room = await ben.locator(".agenda-chat").getAttribute("href");
  // Ben catches up, then leaves the room.
  await ben.goto(`${URL_BASE}${room}`);
  await ben.locator(".room-log").waitFor();
  await ben.goto(`${URL_BASE}/notifications`);

  const ama = await as(ctx, PEOPLE.ama, DESK);
  await ama.goto(`${URL_BASE}${room}`);
  for (const text of ["Who has the slides from Tuesday?", "Found them, thanks!"]) {
    await ama.fill("#chat-input", text);
    await ama.press("#chat-input", "Enter");
    await ama.locator(`.room-msg.mine:has-text("${text}")`).waitFor();
  }
  await ama.context().close();

  // Ben: a count on Messages in the menu, one notification (not one per message), and the room in his inbox.
  await ben.goto(`${URL_BASE}/notifications`);
  assert.match(await ben.locator('.navbar a[href="/messages"] .count').textContent(), /^2\s*unread$/);
  const unreadNotice = ben.locator('article:has(.pill:has-text("New")):has-text("New messages in the QuickBooks class chat")');
  assert.equal(await unreadNotice.count(), 1, "one notice for the room, not one per message");
  assert.match(await unreadNotice.textContent(), /Ama Kollie: Who has the slides/);
  await ben.goto(`${URL_BASE}/messages`);
  const entry = ben.locator('.inbox li.unread:has-text("QuickBooks class chat")');
  assert.match(await entry.textContent(), /Ama: Found them, thanks!/);
  await entry.locator("a").click();
  await ben.locator('.room-msg:has-text("Found them, thanks!")').waitFor();

  // Opening the room is reading it: the count and the notification clear.
  await ben.goto(`${URL_BASE}/messages`);
  assert.equal(await ben.locator('.navbar a[href="/messages"] .count').count(), 0);
  assert.equal(await ben.locator('.inbox li.unread:has-text("QuickBooks class chat")').count(), 0);
  await ben.goto(`${URL_BASE}/notifications`);
  assert.equal(await ben.locator('article:has-text("New messages in the QuickBooks class chat"):has(.pill:has-text("New"))').count(), 0);

  // The lecturer received it too.
  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.goto(`${URL_BASE}/notifications`);
  await leo.locator('article:has-text("New messages in the QuickBooks class chat")').first().waitFor();
  await leo.context().close();
  await ben.context().close();
});

test("on a phone in the app, a class chat and the Community fill the screen", async () => {
  const [{ id: classId }] = await testDb(`SELECT "classId" AS id FROM enrolment WHERE status = 'ACTIVE' LIMIT 1`);
  const ama = await as(ctx, PEOPLE.ama);
  await ama.addInitScript(() => Object.defineProperty(navigator, "userAgent", { get: () => "Mobile TIMELearningApp/1.0.3" }));
  for (const [path, name] of [[`/classroom/${classId}`, "class"], ["/community", "community"]]) {
    await ama.goto(`${URL_BASE}${path}`);
    assert.equal(await ama.locator(".app-tabs").isVisible(), false);
    const box = await ama.locator("#chat-input").boundingBox();
    assert.ok(box.y + box.height <= 844 && box.y > 700, `the message box sits at the bottom (${box.y})`);
    if (process.env.SHOT_DIR) await ama.screenshot({ path: `${process.env.SHOT_DIR}/room-${name}.png` });
    await ama.click('.room-info summary[title="About this chat"]');
    assert.equal(await ama.locator(".room-panel").isVisible(), true);
    if (process.env.SHOT_DIR) await ama.screenshot({ path: `${process.env.SHOT_DIR}/room-${name}-info.png` });
  }
  assert.deepEqual(ama.problems, []);
  await ama.context().close();
});
