// Intakes open by themselves on their opening date; students waiting for a course are told when it opens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, as, DESK, makeStaff, PEOPLE, person, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

// Keep the seed's opening dates: March 2027 opens six months before classes start, so it is due now.
const ctx = useApp({}, { keepOpeningDates: true });
const QB = "diploma--quickbooks";

test("the intake opens by itself: every course gets a weekday and a Saturday class", async () => {
  // Registration really opens on 4 January 2027; here the day has already come.
  await testDb(`UPDATE intake SET "opensOn" = '2026-09-08' WHERE name = 'March 2027'`);
  const visitor = await person(ctx);
  await visitor.goto(`${URL_BASE}/catalogue/${QB}`);
  assert.match(await visitor.locator(".course-apply").innerText(), /Create an account to apply/);
  assert.equal(await visitor.locator(`.course-apply a[href="/sign-up?next=%2Fapply%3Fcourse%3D${QB}"]`).count(), 1);
  await visitor.context().close();

  await makeStaff(ctx, PEOPLE.registrar, "REGISTRAR");
  const reg = await as(ctx, PEOPLE.registrar, DESK);
  await reg.goto(`${URL_BASE}/admin/setup`);
  const row = await reg.locator('tr:has-text("March 2027")').innerText();
  assert.match(row, /8 Sept? 2026[\s\S]*82[\s\S]*Open for applications/, row);
  assert.match(await reg.locator('tr:has-text("October 2027")').innerText(), /14 Apr 2027[\s\S]*Planned/);

  // A blended class made before any study centre existed: the registrar gives it one.
  await reg.fill("#centre-name", "Margibi campus");
  await reg.fill("#centre-county", "Margibi");
  await submit(reg, 'button:has-text("Add study centre")');
  await reg.goto(`${URL_BASE}/admin/classes`);
  await reg.click('tr:has-text("Saturdays"):has-text("Blended") a >> nth=0');
  await reg.waitForURL(/\/admin\/classes\/.+/);
  assert.match(await reg.locator("main").innerText(), /has no study centre yet/);
  await reg.click('summary:has-text("Study centre and places")');
  await reg.selectOption("#class-centre", { label: "Margibi campus" });
  await reg.fill("#class-capacity", "25");
  await submit(reg, 'form:has(#class-centre) button:has-text("Save")');
  assert.match(await reg.locator("main").innerText(), /Saturdays · Blended · Margibi campus · 0 of 25 enrolled/);
  await reg.context().close();
  const admin = await as(ctx, ADMIN, DESK);
  await admin.goto(`${URL_BASE}/admin/activity`);
  assert.match(await admin.locator("main").innerText(), /The platform opened for applications the March 2027 intake \(82 new classes\)/);
  await admin.context().close();
  const [{ n }] = await testDb(`SELECT count(*)::int AS n FROM course_class`);
  assert.equal(n, 82, "opening again on later visits adds nothing");
});

test("a visitor creates an account from a course and lands on its application", async () => {
  const joe = { name: "Joseph Toe", email: "joe@example.test", password: "student-password-3" };
  const page = await person(ctx);
  await page.goto(`${URL_BASE}/catalogue/${QB}`);
  await page.click('.course-apply a:has-text("Create an account to apply")');
  await page.waitForURL(/\/sign-up\?next=/);
  assert.match(await page.locator("main").innerText(), /go straight to the application/);
  await page.fill("#name", joe.name);
  await page.fill("#email", joe.email);
  await page.fill("#password", joe.password);
  await submit(page, "form.form button[type=submit]");
  await page.waitForURL(`**/apply?course=${QB}`);
  assert.match(await page.locator(".pick-list label:has(input:checked)").innerText(), /QuickBooks\s+March 2027/);
  await page.context().close();

  // A link that tries to send people to another site after signing in is ignored.
  const other = await person(ctx);
  await other.goto(`${URL_BASE}/sign-in?next=${encodeURIComponent("https://example.com/")}`);
  await other.fill("#email", joe.email);
  await other.fill("#password", joe.password);
  await submit(other, "form.form button[type=submit]");
  assert.equal(new URL(other.url()).pathname, "/dashboard");
  await other.context().close();
});

test("a closed course offers 'Tell me when it opens'; reopening it notifies the student", async () => {
  const reg = await as(ctx, PEOPLE.registrar, DESK);
  await reg.goto(`${URL_BASE}/admin/classes?q=quickbooks`);
  for (const track of ["Weekday afternoons", "Saturdays"]) {
    await submit(reg, `button[aria-label="Close QuickBooks, ${track}"]`);
    await reg.locator(`button[aria-label="Reopen QuickBooks, ${track}"]`).waitFor();
  }
  assert.equal(await reg.locator('button[aria-label^="Reopen QuickBooks"]').count(), 2);

  const ama = { ...PEOPLE.ama };
  const student = await person(ctx);
  await student.goto(`${URL_BASE}/sign-up`);
  await student.fill("#name", ama.name);
  await student.fill("#email", ama.email);
  await student.fill("#password", ama.password);
  await submit(student, "form.form button[type=submit]");
  await student.goto(`${URL_BASE}/catalogue/${QB}`);
  const box = await student.locator(".course-apply").innerText();
  assert.match(box, /Applications open on Wednesday, April 14, 2027/, "the next intake's opening date is shown");
  await submit(student, 'button:has-text("Tell me when it opens")');
  assert.match(await student.locator(".notice.ok").innerText(), /notification when QuickBooks opens/);
  assert.match(await student.locator(".course-apply").innerText(), /Stop telling me/);

  await reg.goto(`${URL_BASE}/admin/classes`);
  assert.match(await reg.locator('section:has-text("Students waiting for a course")').innerText(), /QuickBooks\s+1/);
  await reg.goto(`${URL_BASE}/admin/classes?q=quickbooks`);
  await submit(reg, 'button[aria-label="Reopen QuickBooks, Saturdays"]');
  assert.match(reg.url(), /q=quickbooks/, "the list stays on the search");
  await reg.goto(`${URL_BASE}/admin/classes`);
  assert.equal(await reg.locator('section:has-text("Students waiting for a course")').count(), 0, "the wait is over once told");
  await reg.context().close();

  await student.goto(`${URL_BASE}/notifications`);
  assert.match(await student.locator("main").innerText(), /QuickBooks is open for applications[\s\S]*Apply by/);
  await student.goto(`${URL_BASE}/catalogue/${QB}`);
  assert.match(await student.locator(".course-apply").innerText(), /Apply now/);
  await student.context().close();
});

test("the registrar closes most of an intake at once, keeping the classes that will run", async () => {
  const reg = await as(ctx, PEOPLE.registrar, DESK);
  await reg.goto(`${URL_BASE}/admin/classes`);
  await submit(reg, 'button:has-text("Close ticked classes")');
  assert.match(await reg.locator(".notice.error").innerText(), /Tick at least one class first/);

  await reg.selectOption("#intake-filter", { label: "March 2027" });
  await reg.click('form.inline-form button:has-text("Show")');
  await reg.waitForURL(/intake=/);
  await reg.waitForLoadState("networkidle");
  assert.equal(await reg.locator('tbody tr:has-text("October 2027")').count(), 0, "only March 2027 is listed");
  assert.equal(await reg.locator("tbody tr").count(), 20, "a page at a time");
  await reg.click('a:has-text("Next")');
  await reg.waitForURL(/page=2/);
  assert.match(await reg.locator(".pager").innerText(), /Page 2 of 5/);
  await reg.click('a:has-text("Show all on one page")');
  await reg.waitForURL(/all=1/);
  await reg.waitForLoadState("networkidle");
  await reg.check('input[aria-label="Tick every class shown"]');
  await reg.getByText("82 classes ticked").waitFor();
  for (const track of ["Weekday afternoons", "Saturdays"]) await reg.uncheck(`input[aria-label="Tick School Finance, March 2027, ${track}"]`);
  await reg.getByText("80 classes ticked").waitFor();
  await submit(reg, 'button:has-text("Close ticked classes")');
  // QuickBooks on weekdays was already closed, so 79 classes change.
  assert.match(await reg.locator(".notice.ok").innerText(), /79 classes of the March 2027 intake no longer take applications/);
  assert.match(reg.url(), /intake=.*all=1/, "the list stays on March 2027");
  assert.match(await reg.locator('tr:has-text("School Finance"):has-text("Saturdays")').innerText(), /Open/);
  assert.match(await reg.locator('tr:has-text("QuickBooks"):has-text("Saturdays")').innerText(), /Closed/);
  assert.equal(Number((await testDb(`SELECT count(*) AS n FROM course_class WHERE status = 'OPEN'`))[0].n), 2);

  for (const track of ["Weekday afternoons", "Saturdays"]) await reg.check(`input[aria-label="Tick QuickBooks, March 2027, ${track}"]`);
  await submit(reg, 'button:has-text("Reopen ticked classes")');
  await reg.locator(".notice.ok", { hasText: "Students can apply to 2 classes of the March 2027 intake again." }).waitFor();
  assert.equal(Number((await testDb(`SELECT count(*) AS n FROM course_class WHERE status = 'OPEN'`))[0].n), 4);

  // Finding a class by its course name
  await reg.goto(`${URL_BASE}/admin/classes?q=quickbooks`);
  const rows = await reg.locator("tbody tr").allInnerTexts();
  assert.ok(rows.length >= 2 && rows.every((r) => r.includes("QuickBooks")), "only QuickBooks classes are listed");
  await reg.goto(`${URL_BASE}/admin/classes?q=no-such-course`);
  assert.match(await reg.locator("tbody").innerText(), /No class matches "no-such-course"/);
  await reg.context().close();

  const admin = await as(ctx, ADMIN, DESK);
  await admin.goto(`${URL_BASE}/admin/activity`);
  assert.match(await admin.locator("main").innerText(), /closed applications for 79 classes of the March 2027 intake/);
  await admin.context().close();
});

test("after the registration date, the intake takes no more applications", async () => {
  await testDb(`UPDATE intake SET "registerBy" = CURRENT_DATE - 1 WHERE name = 'March 2027'`);
  const student = await as(ctx, PEOPLE.ama);
  await student.goto(`${URL_BASE}/apply`);
  assert.match(await student.locator("main").innerText(), /No classes are taking applications/);
  await student.goto(`${URL_BASE}/catalogue/${QB}`);
  assert.match(await student.locator(".course-facts").innerText(), /14 Oct 2027/, "the next intake is shown");
  assert.match(await student.locator(".course-apply").innerText(), /Applications open on Wednesday, April 14, 2027/);
  await student.context().close();
});
