// The TIME Assistant doing tasks: a stand-in Grandpa AI says what to do, the person checks the form
// and presses the button, and the platform does it with that person's own permissions.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { ADMIN, as, PEOPLE, setUpClass, testDb, URL_BASE, useApp } from "./helpers.mjs";

const STAND_IN = 3113;
let reply = "", sent = null;
const standIn = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    sent = JSON.parse(body).messages;
    res.setHeader("Content-Type", "application/json");
    if (!reply) { res.statusCode = 503; res.end("{}"); return; }
    res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: reply } }] }));
  });
});
before(() => new Promise((resolve) => standIn.listen(STAND_IN, resolve)));
after(() => new Promise((resolve) => standIn.close(resolve)));
const ctx = useApp({ GRANDPA_API_KEY: "gpa_test_key", GRANDPA_API_URL: `http://localhost:${STAND_IN}/v1` });

const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); };
const say = async (page, words) => {
  if (!(await page.locator(".sa-panel").count())) await page.click(".sa-launch");
  await page.fill("#sa-input", words);
  await page.click('.sa-form button[type=submit]');
};
const chosen = (page, label) => page.locator(`.sa-task .field:has(label:has-text("${label}")) select`).last().evaluate((el) => el.selectedOptions[0]?.textContent ?? "");
let classId;

test("an order makes a practice course: the person is made a lecturer first, and nothing happens before the button", async () => {
  classId = await setUpClass(ctx);
  const admin = await as(ctx, ADMIN);
  await admin.goto(`${URL_BASE}/dashboard`);
  // Grandpa AI only explains, as it did before: the platform still understands the order.
  reply = "I cannot make the change for you from here.";
  await say(admin, `Create a new course name Trial Testing and make ${PEOPLE.ben.name} the Lecturer and open the course to every administrator`);
  await admin.locator('.sa-task h3:has-text("Make someone a lecturer")').waitFor();
  assert.match(await chosen(admin, "Person"), new RegExp(PEOPLE.ben.name));
  assert.ok(!JSON.stringify(sent).includes(PEOPLE.ben.email), "accounts found on the platform are not sent to Grandpa AI");
  const role = async () => (await testDb('SELECT role FROM "user" WHERE email = $1', [PEOPLE.ben.email]))[0].role;
  assert.equal(await role(), "STUDENT", "nothing changes before the button is pressed");
  await admin.waitForTimeout(700);
  await shot(admin, "task-role");
  await admin.click('.sa-task button:has-text("Give this role")');
  await admin.locator('.sa-task.done:has-text("is now Lecturer")').waitFor();
  assert.equal(await role(), "LECTURER");

  await admin.locator('.sa-task h3:has-text("Create a practice course")').waitFor();
  assert.equal(await admin.locator('.sa-task input[name=title]').inputValue(), "Trial Testing");
  assert.match(await chosen(admin, "Lecturer"), new RegExp(PEOPLE.ben.name));
  await shot(admin, "task-course");
  await admin.click('.sa-task button:has-text("Create the course")');
  await admin.locator('.sa-task.done:has-text("Trial Testing was created")').waitFor();
  await shot(admin, "task-done");
  const [course] = await testDb("SELECT active FROM course WHERE title = 'Trial Testing'");
  assert.equal(course.active, false);
  assert.equal((await testDb("SELECT count(*)::int AS n FROM audit_log WHERE action IN ('user.role_changed', 'setup.practice_course') AND summary LIKE '%Ben%'"))[0].n, 2, "both are in the activity log");
  await admin.click('.sa-task.done >> nth=1 >> a:has-text("Open it")');
  await admin.waitForURL(/\/admin\/classes\/.+/);
  await admin.goto(`${URL_BASE}/catalogue`);
  assert.equal(await admin.locator('text=Trial Testing').count(), 0, "students do not see it");
  assert.deepEqual(admin.problems, []);
  await admin.context().close();
});

test("a lecturer posts an announcement and saves a lesson by chatting; office tasks are refused", async () => {
  const leo = await as(ctx, PEOPLE.lecturer);
  await leo.goto(`${URL_BASE}/dashboard`);
  reply = 'I will prepare both.\nTASK {"task":"announce_class","class":"QuickBooks","title":"Saturday practical","message":"Dear class,\\nbring your notebook."}\nTASK {"task":"write_lesson","class":"QuickBooks","module":"Week 9","title":"Keeping records","kind":"online","text":"# Records\\n\\nKeep every receipt in date order."}\nTASK {"task":"give_teaching_role","person":"Leo"}';
  await say(leo, "Tell my class to bring notebooks on Saturday and save a lesson about keeping records");
  await leo.locator('.sa-task textarea').waitFor();
  assert.match(await leo.inputValue(".sa-task textarea"), /Dear class,\nbring your notebook/);
  await leo.fill(".sa-task textarea", "Dear class, bring your notebook and a pen.");
  await leo.click('.sa-task button:has-text("Post it")');
  await leo.locator('.sa-task.done:has-text("Announcement posted")').waitFor();
  assert.equal((await testDb("SELECT count(*)::int AS n FROM announcement WHERE body LIKE '%and a pen.'"))[0].n, 1);
  await leo.click('.sa-task button:has-text("Save the draft")');
  await leo.locator('.sa-task.done:has-text("Lesson saved as a draft")').waitFor();
  assert.deepEqual(await testDb("SELECT l.status, m.title FROM lesson l JOIN module m ON m.id = l.\"moduleId\" WHERE l.title = 'Keeping records'"), [{ status: "DRAFT", title: "Week 9" }]);
  assert.equal(await leo.locator(".sa-task").count(), 2, "a task that is not a lecturer's is left out");
  await leo.context().close();
});

test("a wrong detail is explained, and cancelling changes nothing, even when Grandpa AI is away", async () => {
  const rita = await as(ctx, PEOPLE.registrar);
  await rita.goto(`${URL_BASE}/dashboard`);
  reply = "";
  const count = async () => (await testDb("SELECT count(*)::int AS n FROM course_class"))[0].n;
  const before = await count();
  const [cls] = await testDb('SELECT c.title, i.name, k.track FROM course_class k JOIN course c ON c.id = k."courseId" JOIN intake i ON i.id = k."intakeId" WHERE k.id = $1', [classId]);
  await say(rita, `Add a ${cls.track.toLowerCase()} class for ${cls.title} in ${cls.name}`);
  await rita.locator('.sa-task button:has-text("Add the class")').waitFor();
  assert.equal(await chosen(rita, "Course"), cls.title);
  if (!(await chosen(rita, "Study centre")).includes("campus")) await rita.selectOption(".sa-task select[name=mode]", "ONLINE");
  await rita.click('.sa-task button:has-text("Add the class")');
  await rita.locator('.sa-task .notice.error:has-text("already exists")').waitFor();
  await rita.click('.sa-task button:has-text("Cancel")');
  await rita.locator('.sa-task:has-text("Nothing was changed")').waitFor();
  assert.equal(await count(), before);
  await rita.context().close();
});

test("a clear order is done by the platform, and Grandpa AI only writes the words", async () => {
  const leo = await as(ctx, PEOPLE.lecturer);
  await leo.goto(`${URL_BASE}/dashboard`);
  reply = "Dear class,\nPlease bring your notebooks on Saturday.\n[Your Name]";
  await say(leo, "Please tell my class to bring their notebooks on Saturday");
  await leo.locator('.sa-task h3:has-text("Post an announcement to a class")').waitFor();
  assert.equal(await leo.inputValue(".sa-task textarea"), "Dear class,\nPlease bring your notebooks on Saturday.");
  assert.equal(await leo.inputValue(".sa-task input[name=title]"), "Bring your notebooks on Saturday");
  assert.equal(sent.length, 2, "asked only for the words");
  assert.ok(!JSON.stringify(sent).includes("TASK"));
  await leo.waitForTimeout(600);
  await shot(leo, "order-form");
  await leo.click('.sa-task button:has-text("Cancel")');

  // It says it cannot: its words are not used, and simple ones are there instead.
  reply = "I cannot post this for you from here. Go to My classes.";
  await say(leo, "Tell my class to bring their notebooks on Saturday");
  await leo.locator(".sa-task textarea").waitFor();
  assert.equal(await leo.inputValue(".sa-task textarea"), "Dear class,\n\nPlease bring your notebooks on Saturday.\n\nThank you.");
  await leo.click('.sa-task button:has-text("Cancel")');

  // Everything it can do is one tap away, with no Grandpa AI.
  reply = ""; sent = null;
  await say(leo, "What can you do?");
  await leo.locator(".sa-menu button").first().waitFor();
  await leo.waitForTimeout(600);
  await shot(leo, "order-menu");
  assert.equal(await leo.locator('.sa-menu button:has-text("lecturer")').count(), 0, "only this person's own tasks");
  await leo.click('.sa-menu button:has-text("Save a lesson as a draft")');
  await leo.locator('.sa-task button:has-text("Save the draft")').waitFor();
  assert.equal(sent, null);
  await leo.click('.sa-task button:has-text("Cancel")');

  // An outage is explained, and one tap asks again.
  await say(leo, "How do I send results for approval?");
  await leo.locator('.sa-error button:has-text("Try again")').waitFor();
  reply = "Open My classes and choose Gradebook.";
  await leo.click('.sa-error button:has-text("Try again")');
  await leo.locator('.sa-msg:has-text("choose Gradebook")').waitFor();
  assert.deepEqual(leo.problems.filter((p) => !/503/.test(p)), []);
  await leo.context().close();
});
