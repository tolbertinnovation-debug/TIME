import { test } from "node:test";
import assert from "node:assert/strict";
import { as, PEOPLE, URL_BASE, person, setUpClass, signUp, submit, testDb, useApp } from "./helpers.mjs";

const ctx = useApp();
const cards = (page) => page.locator(".course-card");

test("anyone can browse, search and filter the courses, and open one for its fee, dates and how to apply", async () => {
  const page = await person(ctx);
  await page.goto(`${URL_BASE}/catalogue`);
  assert.equal(new URL(page.url()).pathname, "/catalogue", "no sign-in needed");
  assert.equal(await cards(page).count(), 41);
  assert.match(await page.locator("h1").innerText(), /Find your course/);

  await page.fill("#q", "quickbooks");
  await page.click('button:has-text("Show courses")');
  await page.waitForURL(/q=quickbooks/);
  assert.equal(await cards(page).count(), 1);
  assert.match(await cards(page).first().innerText(), /US\$175[\s\S]*LRD 29,750[\s\S]*10 weeks[\s\S]*Online \(planned\)[\s\S]*8 Mar 2027/);

  await page.goto(`${URL_BASE}/catalogue?fee=ask`);
  assert.equal(await cards(page).count(), 13, "the science lab and Special Education courses have their fee set by admissions");
  await page.goto(`${URL_BASE}/catalogue?school=ministry`);
  assert.equal(await cards(page).count(), 2);
  await page.goto(`${URL_BASE}/catalogue?q=nursing`);
  assert.match(await page.locator(".card.empty").innerText(), /No course matches/);

  await page.goto(`${URL_BASE}/catalogue/diploma--quickbooks`);
  assert.equal(await page.locator("h1").innerText(), "QuickBooks");
  const facts = await page.locator(".course-facts").innerText();
  assert.match(facts, /US\$175[\s\S]*LRD 29,750 per course/);
  assert.match(facts, /Classes begin[\s\S]*register by/);
  assert.equal(await page.locator('.course-apply a[href="/sign-up?next=%2Fcatalogue%2Fdiploma--quickbooks"]').count(), 1, "visitors are asked to create an account, and come back to the course");
  assert.match(await page.locator(".course-apply").innerText(), /Applications open soon/);

  await page.goto(`${URL_BASE}/catalogue/special-education--school-leadership-and-management`);
  assert.match(await page.locator(".course-facts").innerText(), /Rev\. Yekeku/);
  const missing = await page.goto(`${URL_BASE}/catalogue/no-such-course`);
  assert.equal(missing.status(), 404);
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

test("a student goes from a course straight to applying for its open class", async () => {
  await setUpClass(ctx, { pay: false });
  const joe = { name: "Joseph Toe", email: "joe@example.test", password: "student-password-3" };
  const page = await person(ctx);
  await signUp(page, joe);
  await page.goto(`${URL_BASE}/catalogue/diploma--quickbooks`);
  assert.match(await page.locator(".course-facts").innerText(), /Leo Lecturer/, "the assigned lecturer is shown");
  await page.click('.course-apply a:has-text("Apply now")');
  await page.waitForURL(/\/apply\?course=diploma--quickbooks/);
  assert.match(await page.locator("#classId option:checked").innerText(), /QuickBooks/);
  await page.fill("#county", "Bong");
  await submit(page, 'button:has-text("Send application")');
  assert.match(await page.locator(".notice.ok").innerText(), /sent|received|application/i);

  // The registrar closed this course's classes: it will not run this intake.
  await testDb(`UPDATE course_class SET status = 'CLOSED' WHERE "courseId" = 'diploma--school-finance'`);
  await page.goto(`${URL_BASE}/catalogue/diploma--school-finance`);
  assert.match(await page.locator(".course-apply").innerText(), /Applications open soon[\s\S]*Tell me when it opens/);
  await page.goto(`${URL_BASE}/apply?course=diploma--school-finance`);
  assert.match(await page.locator("main").innerText(), /No class of School Finance is open/);
  await page.context().close();

  const staff = await as(ctx, PEOPLE.lecturer);
  await staff.goto(`${URL_BASE}/catalogue/diploma--quickbooks`);
  assert.equal(await staff.locator(".course-apply").count(), 0, "staff are not offered Apply");
  await staff.context().close();
});
