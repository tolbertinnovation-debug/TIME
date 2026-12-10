// Messages: lecturers, students and the office writing to each other, one to one, to a whole class
// and in a group, with the rules on who may write to whom.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, DESK, PEOPLE, setUpClass, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
let classId;
const navCount = (page) => page.locator('.navbar a[href="/messages"] .count');

test("a lecturer and a student write to each other, and unread messages are counted", async () => {
  classId = await setUpClass(ctx);
  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.goto(`${URL_BASE}/teach/${classId}`);
  await leo.click(`a[aria-label="Message ${PEOPLE.ama.name}"]`);
  await leo.waitForURL(/\/messages\/new\?to=/);
  await leo.locator(`.chips li:has-text("${PEOPLE.ama.name}")`).waitFor();
  await leo.fill("#body", "Hello Ama, please finish the first lesson before Saturday.");
  await submit(leo, 'button:has-text("Send message")');
  await leo.waitForURL(/\/messages\/[^/]+#latest$/);
  await leo.locator('.bubble.mine:has-text("finish the first lesson")').waitFor();

  const ama = await as(ctx, PEOPLE.ama);
  await ama.goto(`${URL_BASE}/dashboard`);
  assert.match(await navCount(ama).textContent(), /^1\s*unread$/);
  await ama.locator('.notice:has-text("You have 1 unread message")').waitFor();
  await ama.goto(`${URL_BASE}/messages`);
  await ama.click(`.inbox li.unread a:has-text("${PEOPLE.lecturer.name}")`);
  await ama.locator('.bubble:not(.mine):has-text("finish the first lesson")').waitFor();
  await ama.fill("#reply", "Thank you, I will.");
  await submit(ama, '.composer button:has-text("Send")');
  await ama.locator('.bubble.mine:has-text("Thank you, I will.")').waitFor();
  assert.equal(await navCount(ama).count(), 0, "nothing unread once opened");

  // The lecturer's open conversation shows the reply without reloading.
  await leo.locator('.bubble:not(.mine):has-text("Thank you, I will.")').waitFor({ timeout: 25_000 });
  assert.deepEqual([...leo.problems, ...ama.problems], []);
  await leo.context().close();
  await ama.context().close();
});

test("a student writes to other students, their class staff and the office, but not straight to leadership", async () => {
  const ama = await as(ctx, PEOPLE.ama, DESK);
  await ama.goto(`${URL_BASE}/learn/${classId}`);
  await ama.click('a:has-text("Message your lecturer")');
  await ama.locator(`.chips li:has-text("${PEOPLE.lecturer.name}")`).waitFor();
  assert.equal(await ama.locator("fieldset:has-text('Or a whole group')").count(), 0, "students cannot write to groups");
  const people = await ama.locator(".picker-list strong").allInnerTexts();
  assert.ok(people.includes(PEOPLE.registrar.name));
  assert.ok(people.includes(PEOPLE.ben.name), "other students are offered");
  assert.ok(!people.includes(PEOPLE.dean.name), "leadership is reached through the office");

  // Even a tampered form cannot reach someone a student may not write to.
  const [dean] = await testDb('SELECT id FROM "user" WHERE email = $1', [PEOPLE.dean.email]);
  await ama.evaluate((id) => { const i = document.createElement("input"); i.type = "hidden"; i.name = "to"; i.value = id; document.querySelector("form.form").append(i); }, dean.id);
  await ama.fill("#body", "Hi Dora");
  await submit(ama, 'button:has-text("Send message")');
  await ama.locator('.notice.error:has-text("You cannot write to one of the people you chose")').waitFor();
  assert.equal(await ama.inputValue("#body"), "Hi Dora", "what was written is kept");
  await ama.context().close();
});

test("a lecturer writes to the whole class, and each student replies privately", async () => {
  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.goto(`${URL_BASE}/teach/${classId}`);
  await leo.click('a:has-text("Message the whole class")');
  assert.ok(await leo.isChecked(`input[name=group][value="class:${classId}"]`));
  await leo.fill("#body", "Reminder: our practical is on Saturday at 10.");
  await submit(leo, 'button:has-text("Send message")');
  await leo.locator('.notice.ok:has-text("Sent to 2 people")').waitFor();
  await leo.context().close();

  const ben = await as(ctx, PEOPLE.ben, DESK);
  await ben.goto(`${URL_BASE}/messages`);
  await ben.click(`.inbox a:has-text("${PEOPLE.lecturer.name}")`);
  await ben.locator('.bubble:has-text("practical is on Saturday")').waitFor();
  assert.equal(await ben.locator('.bubble:has-text("finish the first lesson")').count(), 0, "Ben does not see Ama's conversation");

  // Nobody can open a conversation they are not in.
  const [amaLeo] = await testDb(`SELECT c.id FROM conversation c JOIN conversation_member m ON m."conversationId" = c.id JOIN "user" u ON u.id = m."userId" WHERE u.email = $1 AND c."directKey" IS NOT NULL`, [PEOPLE.ama.email]);
  const res = await ben.goto(`${URL_BASE}/messages/${amaLeo.id}`);
  assert.equal(res.status(), 404);
  await ben.context().close();
});

test("the office starts a group conversation", async () => {
  const rita = await as(ctx, PEOPLE.registrar, DESK);
  await rita.goto(`${URL_BASE}/messages/new`);
  for (const name of [PEOPLE.lecturer.name, PEOPLE.dean.name]) {
    await rita.fill("#people-search", name.split(" ")[0]);
    await rita.check(`.picker-list label:has-text("${name}") input`);
  }
  await rita.check('input[name=mode][value="group"]');
  await rita.fill("#title", "QuickBooks planning");
  await rita.fill("#body", "Shall we meet on Monday to plan the next intake?");
  await submit(rita, 'button:has-text("Send message")');
  await rita.locator('h1:has-text("QuickBooks planning")').waitFor();
  assert.deepEqual(rita.problems, []);
  await rita.context().close();

  const dora = await as(ctx, PEOPLE.dean, DESK);
  await dora.goto(`${URL_BASE}/messages`);
  await dora.click('.inbox a:has-text("QuickBooks planning")');
  await dora.fill("#reply", "Monday works for me.");
  await submit(dora, '.composer button:has-text("Send")');
  await dora.context().close();

  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.goto(`${URL_BASE}/messages`);
  await leo.click('.inbox a:has-text("QuickBooks planning")');
  await leo.locator(`.bubble:has-text("Monday works for me.") .bubble-who:has-text("${PEOPLE.dean.name}")`).waitFor();
  await leo.context().close();
});
