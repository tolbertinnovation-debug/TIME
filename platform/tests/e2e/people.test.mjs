// Profiles, the people directory, students writing to each other, blocking and reporting, and the
// TIME Community chat with announcements.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, DESK, PEOPLE, person, setUpClass, signUp, submit, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const LIVE = { timeout: 15_000 };
// A student at another TIME school, in no class with Ama.
const CARA = { name: "Cara Weah", email: "cara@example.test", password: "student-password-3" };

test("a student adds a photo and a few words, and other people see them", async () => {
  await setUpClass(ctx);
  const cara = await person(ctx, DESK);
  await signUp(cara, CARA);
  await cara.context().close();

  const ama = await as(ctx, PEOPLE.ama);
  await ama.goto(`${URL_BASE}/dashboard`);
  await ama.click('.nudge a:has-text("Set up your profile")');
  await ama.waitForURL(`${URL_BASE}/account/settings`);
  // Any picture will do: it is made small and square on the phone before it is sent.
  const picture = await ama.screenshot({ type: "png", clip: { x: 0, y: 0, width: 300, height: 200 } });
  await ama.setInputFiles("#photo", { name: "me.png", mimeType: "image/png", buffer: picture });
  await ama.locator('.photo-pick .notice.ok:has-text("Your new photo is saved")').waitFor();
  const src = await ama.locator(".who img.avatar").getAttribute("src");
  assert.match(src, /^\/api\/photo\/[^?]+\?v=\d+$/);
  const photo = await ama.request.get(`${URL_BASE}${src}`);
  assert.equal(photo.headers()["content-type"], "image/jpeg");
  assert.ok((await photo.body()).length < 200_000);
  // Photos are for people signed in to the platform only.
  assert.equal((await fetch(`${URL_BASE}${src}`)).status, 401);

  await ama.fill("#bio", "I teach Grade 3 in Kakata and I love football.");
  await submit(ama, 'button:has-text("Save profile")');
  await ama.locator('.notice.ok:has-text("Your profile has been saved")').waitFor();
  await ama.goto(`${URL_BASE}/dashboard`);
  assert.equal(await ama.locator(".nudge").count(), 0, "no nudge once there is a photo");

  assert.deepEqual(ama.problems, []);
  await ama.context().close();

  // Ben, her classmate, finds her in the directory with her photo and words.
  const ben = await as(ctx, PEOPLE.ben, DESK);
  await ben.goto(`${URL_BASE}/people?scope=classmates`);
  const card = ben.locator('.person-card:has-text("Ama Kollie")');
  await card.locator('.pill:has-text("Classmate")').waitFor();
  assert.match(await card.locator("img.face").getAttribute("src"), /^\/api\/photo\//);
  assert.equal(await ben.locator('.person-card:has-text("Cara Weah")').count(), 0, "not a classmate");
  await card.locator(".person-main").click();
  await ben.locator('.profile-bio:has-text("I love football")').waitFor();
  await ben.locator('.tags li.shared:has-text("QuickBooks")').waitFor();
  await ben.context().close();
});

test("students from different schools write to each other; a student can block and report", async () => {
  // Cara, at another school, finds Ama by name and writes to her.
  const cara = await as(ctx, CARA, DESK);
  await cara.goto(`${URL_BASE}/people`);
  await cara.fill("#q", "Ama");
  await Promise.all([cara.waitForURL(/q=Ama/), cara.click(".people-search button[type=submit]")]);
  await cara.click('.person-card:has-text("Ama Kollie") a:has-text("Message")');
  await cara.waitForURL(/\/messages\/new\?to=/);
  await cara.locator('.chips:has-text("Ama Kollie")').waitFor();
  await cara.fill("#body", "Hi Ama! I study at the School of Education. Want to share notes?");
  await submit(cara, 'form.card button[type=submit]');
  await cara.waitForURL(/\/messages\/[^/]+#latest$/);

  const ama = await as(ctx, PEOPLE.ama, DESK);
  await ama.goto(`${URL_BASE}/messages`);
  const convo = ama.locator('.inbox li.unread:has-text("Cara Weah")');
  assert.match(await convo.textContent(), /Want to share notes\?/);
  await convo.locator("a").click();
  await ama.locator('.bubble:has-text("Want to share notes?")').waitFor();
  await ama.fill("#reply", "Sure, Cara!");
  await submit(ama, '.composer button[type=submit]');
  await ama.locator('.bubble.mine:has-text("Sure, Cara!")').waitFor();

  // Students see each other's role, not their student numbers.
  await cara.goto(`${URL_BASE}/messages/new`);
  await cara.fill("#people-search", "Ben");
  const benRow = cara.locator('.picker-list li:has-text("Ben Dolo")');
  assert.doesNotMatch(await benRow.textContent(), /TIME-\d{4}/);

  // Ama blocks Cara from her profile. Cara can no longer write, and is not offered the button.
  await ama.click('.convo-head a.plain-link');
  await ama.waitForURL(/\/people\//);
  const caraProfile = ama.url();
  await submit(ama, '#report button:has-text("Block")');
  await ama.locator('.notice.ok:has-text("Blocked")').waitFor();
  await ama.locator('#report button:has-text("Unblock")').waitFor();
  const amaProfile = await (async () => { await cara.goto(`${URL_BASE}/people?q=Ama`); return cara.locator('.person-card:has-text("Ama Kollie") .person-main').getAttribute("href"); })();
  assert.equal(await cara.locator('.person-card:has-text("Ama Kollie") a:has-text("Message")').count(), 0);
  await cara.goto(`${URL_BASE}${amaProfile}`);
  assert.equal(await cara.locator('a:has-text("Send a message")').count(), 0);
  await cara.goto(`${URL_BASE}/messages`);
  await cara.locator('.inbox li:has-text("Ama Kollie") a').click();
  await cara.locator('.notice.info:has-text("You cannot write in this conversation")').waitFor();
  assert.equal(await cara.locator("#reply").count(), 0);
  // Staff cannot be blocked.
  await ama.goto(`${URL_BASE}/people?scope=staff&q=Leo`);
  await ama.click('.person-card:has-text("Leo Lecturer") .person-main');
  assert.equal(await ama.locator('#report button:has-text("Block")').count(), 0);

  // Ama reports Cara; the registrar is told and deals with it.
  await ama.goto(caraProfile);
  await ama.click('#report summary:has-text("Report Cara Weah")');
  await ama.fill("#reason", "She kept messaging me after I said no.");
  await submit(ama, 'button:has-text("Send report")');
  await ama.locator('.notice.ok:has-text("The TIME office will look into it")').waitFor();
  const rita = await as(ctx, PEOPLE.registrar, DESK);
  await rita.goto(`${URL_BASE}/notifications`);
  await rita.locator('article:has-text("A person was reported: Cara Weah")').waitFor();
  await rita.goto(`${URL_BASE}/admin/conduct`);
  const report = rita.locator('li.card:has-text("Cara Weah")');
  assert.match(await report.textContent(), /kept messaging me/);
  assert.match(await report.textContent(), /Reported by Ama Kollie/);
  await submit(rita, 'li.card:has-text("Cara Weah") button:has-text("Mark as dealt with")');
  await rita.locator('.notice.ok:has-text("Marked as dealt with")').waitFor();
  assert.equal(await rita.locator('li.card:has-text("Cara Weah")').count(), 0);
  // Students cannot open the reports page.
  await ama.goto(`${URL_BASE}/admin/conduct`);
  assert.doesNotMatch(ama.url(), /\/admin\/conduct/);

  assert.deepEqual([...ama.problems, ...cara.problems, ...rita.problems], []);
  for (const p of [ama, cara, rita]) await p.context().close();
});

test("everyone chats in the TIME Community; the office posts an announcement that reaches every student", async () => {
  const ben = await as(ctx, PEOPLE.ben, DESK);
  await ben.goto(`${URL_BASE}/community`);
  await ben.locator('.room-empty:has-text("Welcome to the TIME Community")').waitFor();
  assert.equal(await ben.locator(".announce-btn").count(), 0, "students cannot post announcements");
  assert.equal(await ben.locator(".room-lock").count(), 0);

  const ama = await as(ctx, PEOPLE.ama, DESK);
  await ama.goto(`${URL_BASE}/community`);
  await ben.fill("#chat-input", "Hello from the QuickBooks class!");
  await ben.press("#chat-input", "Enter");
  await ben.locator('.room-msg.mine:has-text("Hello from the QuickBooks class!")').waitFor();
  await ama.locator('.room-msg:has-text("Hello from the QuickBooks class!")').waitFor(LIVE);

  // Ama blocked Cara: Cara's Community messages are hidden from Ama, but others see them.
  const cara = await as(ctx, CARA, DESK);
  await cara.goto(`${URL_BASE}/community`);
  await cara.fill("#chat-input", "Anyone selling textbooks?");
  await cara.press("#chat-input", "Enter");
  await ben.locator('.room-msg:has-text("Anyone selling textbooks?")').waitFor(LIVE);
  // Ben reports that message from the chat; the report carries what she wrote.
  const caras = ben.locator('.room-msg:has-text("Anyone selling textbooks?")');
  await caras.hover();
  await caras.locator('.room-tools a:has-text("Report")').click();
  await ben.waitForURL(/\/people\/.+\?report=/);
  await ben.fill("#reason", "Selling things in the Community.");
  await submit(ben, 'button:has-text("Send report")');
  await ben.locator('.notice.ok:has-text("The TIME office will look into it")').waitFor();
  await ben.goto(`${URL_BASE}/community`);
  await ama.reload();
  await ama.locator('.room-msg:has-text("Hello from the QuickBooks class!")').waitFor();
  assert.equal(await ama.locator('.room-msg:has-text("Anyone selling textbooks?")').count(), 0);
  await cara.context().close();

  // The registrar posts an announcement.
  await ama.goto(`${URL_BASE}/dashboard`);
  const rita = await as(ctx, PEOPLE.registrar, DESK);
  await rita.goto(`${URL_BASE}/community`);
  await rita.click(".announce-btn");
  await rita.fill("#chat-input", "Classes resume on Monday 4 January. Welcome back!");
  await rita.click('.room-compose button:has-text("Announce")');
  await rita.locator('.room-msg.announce:has-text("Classes resume on Monday")').waitFor();

  // Ben, with the room open, sees it pinned at the top.
  await ben.locator('.room-pin:has-text("Announcement from Rita Registrar"):has-text("Classes resume")').waitFor(LIVE);
  // Ama, elsewhere: a notification, a count on Community, and the announcement on her home page.
  await ama.goto(`${URL_BASE}/notifications`);
  await ama.locator('article:has(.pill:has-text("New")):has-text("Announcement from Rita Registrar")').waitFor();
  assert.match(await ama.locator('.navbar a[href="/community"] .count').textContent(), /^\d+\s*new$/);
  await ama.goto(`${URL_BASE}/dashboard`);
  await ama.locator('.announce-card:has-text("Classes resume on Monday")').waitFor();
  await ama.click('.announce-card a:has-text("Open the TIME Community")');
  await ama.click('.room-info summary[title="About this chat"]');
  await ama.locator('.ann-list:has-text("Classes resume on Monday")').waitFor();
  await ama.goto(`${URL_BASE}/dashboard`);
  assert.equal(await ama.locator('.navbar a[href="/community"] .count').count(), 0, "opening the Community reads it");

  // The office can remove a student's message.
  const bens = rita.locator('.room-msg:has-text("Hello from the QuickBooks class!")');
  rita.once("dialog", (d) => d.accept());
  await bens.hover();
  await bens.locator('.room-tools button:has-text("Remove")').click();
  await ben.locator('.room-removed').first().waitFor(LIVE);

  await rita.goto(`${URL_BASE}/admin/conduct`);
  await rita.locator('li.card:has-text("Selling things") .report-quote:has-text("Anyone selling textbooks?")').waitFor();

  // Signed out, the Community feed is closed.
  assert.equal((await fetch(`${URL_BASE}/api/community`)).status, 401);
  assert.deepEqual([...ama.problems, ...ben.problems, ...rita.problems], []);
  for (const p of [ama, ben, rita]) await p.context().close();
});
