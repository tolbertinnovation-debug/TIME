// Bringing students into a class: the office adds them, or sends a registration link. News of a class
// reaches only the students attending it. Choosing a class on the Apply page by searching.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ADMIN, as, DESK, PEOPLE, person, setUpClass, signUp, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const shot = async (page, name, more = {}) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, ...more }); };
const JOE = { name: "Joseph Toe", email: "joe@example.test", password: "student-password-3" };
const SIA = { name: "Sia Stranger", email: "sia@example.test", password: "student-password-4" };
const ok = (page) => page.locator(".notice.ok").innerText();
let paidClass, practice, link;

test("a new course gets its students from the office, and one added by mistake is taken out", async () => {
  paidClass = await setUpClass(ctx, { pay: false });
  for (const s of [JOE, SIA]) { const p = await person(ctx); await signUp(p, s); await p.context().close(); }
  // A practice course, as the Assistant makes it: closed, and not in the public list.
  const [{ id: intake }] = await testDb("SELECT id FROM intake WHERE name = 'March 2027'");
  const [like] = await testDb("SELECT \"schoolId\", \"programId\" FROM course LIMIT 1");
  await testDb(`INSERT INTO course (id, title, "schoolId", "programId", "deliveryMode", active) VALUES ('practice--trial', 'Trial Testing', $1, $2, 'ONLINE', false)`, [like.schoolId, like.programId]);
  practice = "trial-class";
  await testDb(`INSERT INTO course_class (id, "courseId", "intakeId", track, mode, status) VALUES ($1, 'practice--trial', $2, 'WEEKDAY', 'ONLINE', 'CLOSED')`, [practice, intake]);
  await testDb(`INSERT INTO class_staff ("classId", "userId", role) SELECT $1, id, 'LECTURER' FROM "user" WHERE email = $2`, [practice, PEOPLE.lecturer.email]);

  const admin = await as(ctx, ADMIN);
  await admin.goto(`${URL_BASE}/admin/classes/${practice}`);
  await admin.fill("#find", "joseph");
  await admin.click('form[role=search] button:has-text("Search")');
  await admin.waitForURL(/find=joseph/);
  assert.equal(await admin.locator(".pick-list label").count(), 1);
  await admin.check('.pick-list label:has-text("Joseph Toe") input');
  await shot(admin, "add-students", { fullPage: true });
  await submit(admin, 'button:has-text("Add ticked students")');
  assert.match(await ok(admin), /Joseph Toe was added/);

  const joe = await as(ctx, JOE);
  await joe.goto(`${URL_BASE}/notifications`);
  assert.match(await joe.locator("main").innerText(), /You were added to Trial Testing/);
  assert.equal((await joe.goto(`${URL_BASE}/learn/${practice}`)).status(), 200, "a course with no fee opens at once");

  // Ama has no payment or work in QuickBooks yet, so taking her out leaves nothing behind.
  await admin.goto(`${URL_BASE}/admin/classes/${paidClass}`);
  await submit(admin, 'button[aria-label="Remove Ama Kollie"]');
  assert.match(await ok(admin), /Ama Kollie was removed/);
  assert.equal((await testDb("SELECT count(*)::int AS n FROM charge"))[0].n, 1, "only Ben is still charged");
  await admin.check('.pick-list label:has-text("Ama Kollie") input');
  await submit(admin, 'button:has-text("Add ticked students")');
  assert.equal((await testDb("SELECT count(*)::int AS n FROM charge"))[0].n, 2);
  assert.deepEqual([...admin.problems, ...joe.problems], []);
  await admin.context().close();
  await joe.context().close();
});

test("a registration link brings a new student to the class, until it is turned off", async () => {
  const admin = await as(ctx, ADMIN);
  await admin.goto(`${URL_BASE}/admin/classes/${practice}`);
  await submit(admin, 'button:has-text("Make a registration link")');
  link = new URL(await admin.inputValue(".join-url")).pathname;
  assert.match(link, /^\/join\/[\w-]{12}$/);
  await shot(admin, "join-link");

  const leo = await as(ctx, PEOPLE.lecturer);
  await leo.goto(`${URL_BASE}/teach/${practice}`);
  await leo.click('summary:has-text("Registration link")');
  assert.ok((await leo.inputValue(".join-url")).endsWith(link), "the lecturer can share it too");
  await leo.goto(URL_BASE + link);
  assert.match(await leo.locator("main").innerText(), /This link is for students/);
  await leo.context().close();

  const kou = await person(ctx);
  await kou.goto(URL_BASE + link);
  assert.match(await kou.locator("main").innerText(), /Trial Testing[\s\S]*Leo Lecturer[\s\S]*First, your account/);
  await shot(kou, "join-visitor");
  await kou.click('a:has-text("Create an account") >> visible=true >> nth=-1');
  await kou.waitForURL(/\/sign-up\?next=/);
  await kou.fill("#name", "Kou Newcomer");
  await kou.fill("#email", "kou@example.test");
  await kou.fill("#password", "student-password-5");
  await submit(kou, "form.form button[type=submit]");
  await kou.waitForURL(`**${link}`);
  await kou.fill("#county", "Nimba");
  await shot(kou, "join-form", { fullPage: true });
  await submit(kou, 'button:has-text("Register for this class")');
  await kou.waitForURL(/\/apply\?ok=/);
  assert.match(await kou.locator("table").innerText(), /Trial Testing[\s\S]*Waiting/);
  assert.equal(await kou.locator('.pick-list label:has-text("Trial Testing")').count(), 0, "it is not in the public list");
  await kou.goto(URL_BASE + link);
  assert.match(await kou.locator("main").innerText(), /You have registered/);

  await admin.goto(`${URL_BASE}/admin/approvals`);
  await submit(admin, 'article:has-text("Kou Newcomer") button[value="APPROVED"]');
  assert.equal((await kou.goto(`${URL_BASE}/learn/${practice}`)).status(), 200);

  await admin.goto(`${URL_BASE}/admin/classes/${practice}`);
  await submit(admin, 'button:has-text("Turn the link off")');
  const sia = await as(ctx, SIA);
  await sia.goto(URL_BASE + link);
  assert.match(await sia.locator("main").innerText(), /This link no longer works/);
  assert.deepEqual([...admin.problems, ...kou.problems], []);
  for (const p of [admin, kou, sia]) await p.context().close();
});

test("news of a class reaches only the students attending it", async () => {
  await testDb("DELETE FROM notification");
  // In QuickBooks, only Ben has paid: Ama is enrolled but cannot open the class yet.
  await testDb(`INSERT INTO payment (id, "enrolmentId", "amountCents", method, reference, "paidOn", status) SELECT 'pay-ben', e.id, 5000, 'MOBILE_MONEY', 'T1', now(), 'CONFIRMED' FROM enrolment e JOIN "user" u ON u.id = e."userId" WHERE u.email = $1 AND e."classId" = $2`, [PEOPLE.ben.email, paidClass]);
  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.goto(`${URL_BASE}/teach/${paidClass}`);
  await leo.fill("#ann-title", "Bring your notebooks");
  await leo.fill("#ann-body", "We begin the cash book on Saturday.");
  await submit(leo, 'button:has-text("Post announcement")');
  await leo.goto(`${URL_BASE}/teach/${paidClass}/content`);
  await leo.fill("#module-title", "Week 1");
  await submit(leo, 'button:has-text("Add module")');
  await leo.click('a:has-text("Write a lesson")');
  await leo.waitForURL(/content\/new/);
  await leo.fill("#title", "The cash book");
  await leo.fill("#body", "A cash book records money coming in and going out each day.");
  await submit(leo, 'button:has-text("Publish to students")');
  assert.match(await ok(leo), /Lesson published\. Students can open it now\. 1 student was told/);
  const told = await testDb('SELECT DISTINCT u.name FROM notification n JOIN "user" u ON u.id = n."userId"');
  assert.deepEqual(told.map((t) => t.name), [PEOPLE.ben.name], "not Ama, not other classes, not the office");
  assert.equal((await testDb("SELECT count(*)::int AS n FROM notification"))[0].n, 2);
  await leo.context().close();
});

test("a student finds a class by searching, and an administrator deletes a wrong lesson", async () => {
  // Every course has a class, as when an intake opens.
  await testDb(`INSERT INTO course_class (id, "courseId", "intakeId", track, mode, status) SELECT 'open-' || c.id, c.id, (SELECT id FROM intake WHERE name = 'March 2027'), 'SATURDAY', 'ONLINE', 'OPEN' FROM course c WHERE c.active ON CONFLICT DO NOTHING`);
  const sia = await as(ctx, SIA);
  await sia.goto(`${URL_BASE}/apply`);
  assert.equal(await sia.locator(".pick-list label").count(), 8, "only a few are shown at first");
  await shot(sia, "apply-first");
  await sia.fill("#class-search", "quickbooks saturday");
  await sia.waitForFunction(() => document.querySelectorAll(".pick-list label").length === 1);
  await shot(sia, "apply-search");
  await sia.press("#class-search", "Enter");
  assert.equal(new URL(sia.url()).search, "", "Enter does not send the application");
  await sia.check(".pick-list input");
  await sia.fill("#class-search", "zzz");
  await sia.locator('#class-count:has-text("No open class matches")').waitFor();
  assert.equal(await sia.locator(".pick-list input:checked").count(), 1, "the chosen class stays");
  await sia.fill("#county", "Bong");
  await submit(sia, 'button:has-text("Send application")');
  assert.match(await sia.locator("table").innerText(), /QuickBooks · March 2027 · Saturdays/);
  assert.deepEqual(sia.problems, []);
  await sia.context().close();

  const admin = await as(ctx, ADMIN);
  await admin.goto(`${URL_BASE}/admin/content`);
  await admin.click('a[aria-label="Read The cash book"]');
  await admin.waitForURL(/\/admin\/content\/.+/);
  await admin.click('summary:has-text("Something is wrong")');
  await admin.fill("input[name=reason]", "This is for another course.");
  await shot(admin, "review-lesson", { fullPage: true });
  await submit(admin, 'button:has-text("Delete the lesson")');
  assert.match(await ok(admin), /The cash book was deleted/);
  assert.equal((await testDb("SELECT count(*)::int AS n FROM lesson"))[0].n, 0);
  assert.equal((await testDb("SELECT count(*)::int AS n FROM notification WHERE title = 'Lesson deleted: The cash book'"))[0].n, 1);
  assert.deepEqual(admin.problems, []);
  await admin.context().close();
});
