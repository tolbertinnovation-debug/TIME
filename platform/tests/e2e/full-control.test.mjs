// A system administrator adds anyone to a class, pauses, removes and brings them back, and
// suspends, restores or deletes an account. Nobody else can.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ADMIN, as, DESK, PEOPLE, person, setUpClass, signIn, signUp, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true }); };
const JOE = { name: "Joseph Toe", email: "joe@example.test", password: "student-password-3" };
// Waits for this very message: the one from the step before may still be on the screen.
const said = (page, text) => page.locator(`.notice:has-text("${text}")`).waitFor();
const idOf = async (email) => (await testDb('SELECT id FROM "user" WHERE email = $1', [email]))[0].id;
let classId;

test("a student is paused, removed and brought back, and keeps their record", async () => {
  classId = await setUpClass(ctx);
  const ama = await as(ctx, PEOPLE.ama);
  const admin = await as(ctx, ADMIN, DESK);
  const opens = async () => (await ama.goto(`${URL_BASE}/learn/${classId}`)) && new URL(ama.url()).pathname === `/learn/${classId}` && (await ama.locator("h1").innerText()).includes("QuickBooks");
  const press = async (label, text) => { await admin.goto(`${URL_BASE}/admin/classes/${classId}`); await submit(admin, `button[aria-label="${label} Ama Kollie"]`); await said(admin, text); };
  assert.equal(await opens(), true);
  await press("Pause", "Ama Kollie is paused");
  assert.equal(await opens(), false, "a paused student cannot open the class");
  await press("Bring back", "is back in QuickBooks");
  assert.equal(await opens(), true);
  await press("Remove", "was removed from QuickBooks");
  assert.equal(await opens(), false);
  assert.equal((await testDb("SELECT count(*)::int AS n FROM payment"))[0].n, 2, "the payment is kept");
  await ama.goto(`${URL_BASE}/notifications`);
  assert.match(await ama.locator("main").innerText(), /You were removed from a class: QuickBooks/);
  await press("Bring back", "is back");
  assert.deepEqual([...admin.problems], []);
  await shot(admin, "control-class");
  await admin.context().close();
  await ama.context().close();
});

test("anyone can be added: a member of staff as a student, a student account as a lecturer", async () => {
  const p = await person(ctx); await signUp(p, JOE); await p.context().close();
  const admin = await as(ctx, ADMIN, DESK);
  const add = async (name, role) => {
    await admin.goto(`${URL_BASE}/admin/classes/${classId}?find=${encodeURIComponent(name)}`);
    await admin.check(`.pick-list label:has-text("${name}") input`);
    await admin.selectOption("#as", role);
    await submit(admin, 'button:has-text("Add ticked people")');
  };
  await add("Dora Dean", "FACILITATOR");
  await said(admin, "Change their role to"); // an office role is never taken away in passing
  await add("Dora Dean", "STUDENT");
  await said(admin, "Dora Dean was added");
  await add("Joseph Toe", "LECTURER");
  await said(admin, "Joseph Toe was added");
  assert.equal((await testDb('SELECT role FROM "user" WHERE email = $1', [JOE.email]))[0].role, "LECTURER");

  const joe = await as(ctx, JOE);
  assert.equal((await joe.goto(`${URL_BASE}/teach/${classId}`)).status(), 200);
  assert.match(await joe.locator("h1").innerText(), /QuickBooks/);
  const dora = await as(ctx, PEOPLE.dean, DESK);
  assert.ok(await dora.locator('a[href="/my-classes"]').count(), "staff who study find their class in the menu");
  await dora.goto(`${URL_BASE}/my-classes`);
  assert.match(await dora.locator("main").innerText(), /QuickBooks/);
  await dora.goto(`${URL_BASE}/fees`);
  assert.match(await dora.locator("h1").innerText(), /Fees/);
  assert.deepEqual([...admin.problems, ...joe.problems, ...dora.problems], []);
  for (const page of [admin, joe, dora]) await page.context().close();
});

test("one page does everything with a person, down to deleting the account", async () => {
  const admin = await as(ctx, ADMIN);
  const id = await idOf(PEOPLE.ben.email);
  const page = `${URL_BASE}/admin/users/${id}`;
  await admin.goto(`${URL_BASE}/people/${id}`);
  await admin.click('a:has-text("Manage this person")');
  await admin.waitForURL(page);
  // Into another class, then straight out again: nothing is recorded there, so nothing is left behind.
  const [{ id: second }] = await testDb(`SELECT b.id FROM course_class a JOIN course_class b ON b."courseId" = a."courseId" AND b."intakeId" = a."intakeId" AND b.id <> a.id WHERE a.id = $1`, [classId]);
  await admin.goto(page);
  await admin.click('summary:has-text("Add Ben Dolo to a class")');
  await admin.fill("#class-search", "QuickBooks");
  await admin.check(`.pick-list input[value="${second}"]`);
  await submit(admin, 'button:has-text("Add to this class")');
  await said(admin, "Ben Dolo was added to QuickBooks");
  const inSecond = async () => (await testDb("SELECT count(*)::int AS n FROM enrolment WHERE \"classId\" = $1", [second]))[0].n;
  assert.equal(await inSecond(), 1);
  await submit(admin, `li:has(a[href="/admin/classes/${second}"]) button:has-text("Remove")`);
  await said(admin, "was removed");
  assert.equal(await inSecond(), 0);
  await submit(admin, 'button:has-text("Suspend account")');
  await said(admin, "suspended");
  assert.equal(new URL(admin.url()).pathname, `/admin/users/${id}`);
  await shot(admin, "control-person");
  const ben = await person(ctx);
  await submit(admin, 'button:has-text("Restore account")');
  await said(admin, "is active again");
  await signIn(ben, PEOPLE.ben);
  await ben.context().close();

  await admin.click('summary:has-text("Delete this account")');
  await admin.fill("#reason", "Made the account twice");
  await admin.check('input[name="confirm"]');
  await submit(admin, 'button:has-text("Delete account")');
  await said(admin, "has been deleted");
  assert.equal(new URL(admin.url()).pathname, "/admin/users");
  assert.equal((await testDb('SELECT name FROM "user" WHERE id = $1', [id]))[0].name, "Deleted account");
  assert.equal((await testDb("SELECT count(*)::int AS n FROM payment"))[0].n, 2, "fee records are kept");
  assert.equal((await testDb("SELECT count(*)::int AS n FROM audit_log WHERE action = 'account.erased' AND summary LIKE '%Made the account twice%'"))[0].n, 1);

  // Their own account has no such buttons.
  await admin.goto(`${URL_BASE}/admin/users/${await idOf(ADMIN.email)}`);
  assert.equal(await admin.locator('button:has-text("Suspend account"), button:has-text("Delete account")').count(), 0);
  assert.deepEqual([...admin.problems], []);
  await admin.context().close();
});

test("the registrar does not have these controls", async () => {
  const reg = await as(ctx, PEOPLE.registrar, DESK);
  await reg.goto(`${URL_BASE}/admin/classes/${classId}`);
  assert.equal(await reg.locator('button[aria-label^="Pause"], #as').count(), 0);
  await reg.goto(`${URL_BASE}/admin/users/${await idOf(PEOPLE.ama.email)}`);
  assert.match(reg.url(), /\/dashboard/);
  await reg.context().close();
});
