import { test } from "node:test";
import assert from "node:assert/strict";
import { as, PEOPLE, URL_BASE, person, setUpClass, signUp, submit, testDb, useApp } from "./helpers.mjs";

const ctx = useApp();
const cards = (page) => page.locator(".course-card");

test("anyone can browse, search and filter the courses, and open one for its fee, dates and how to apply", async () => {
  const page = await person(ctx);
  await page.goto(`${URL_BASE}/catalogue`);
  assert.equal(new URL(page.url()).pathname, "/catalogue", "no sign-in needed");
  assert.equal(await cards(page).count(), 8, "8 courses a page");
  assert.match(await page.locator("#courses").innerText(), /Showing 1–8 of 41 courses\. Page 1 of 6\./);
  assert.match(await page.locator("h1").innerText(), /Find your course/);

  await page.fill("#q", "quickbooks");
  await page.click('button:has-text("Show courses")');
  await page.waitForURL(/q=quickbooks/);
  assert.equal(await cards(page).count(), 1);
  assert.match(await cards(page).first().innerText(), /QuickBooks[\s\S]*US\$175 · Starts 8 Mar 2027[\s\S]*View course/);
  assert.doesNotMatch(await cards(page).first().innerText(), /10 weeks|LRD/, "length and LRD wait on the course page");

  await page.goto(`${URL_BASE}/catalogue?fee=ask`);
  assert.match(await page.locator("#courses").innerText(), /Showing 1–8 of 13 matching courses \(of 41\)\. Page 1 of 2\./, "the science lab and Special Education courses have their fee set by admissions");
  await page.goto(`${URL_BASE}/catalogue?school=ministry`);
  assert.equal(await cards(page).count(), 2);
  assert.equal(await page.locator("nav.pages").count(), 0, "no pages when everything fits on one");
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

test("the course list shows 8 courses a page, with Previous, Next and page numbers that keep the filters", async () => {
  const page = await person(ctx);
  await page.goto(`${URL_BASE}/catalogue`);
  const pages = page.locator('nav[aria-label="Pages of courses"]');
  assert.equal(await pages.locator('[aria-current="page"]').innerText(), "1");
  assert.equal(await pages.locator('[aria-disabled="true"]:has-text("Previous")').count(), 1, "no page before the first");
  const first = await cards(page).first().innerText();

  await pages.locator('a:has-text("Next")').click();
  await page.waitForURL(/page=2#courses/);
  assert.equal(await cards(page).count(), 8);
  assert.match(await page.locator("#courses").innerText(), /Showing 9–16 of 41 courses\. Page 2 of 6\./);
  assert.notEqual(await cards(page).first().innerText(), first, "a new set of courses");

  await pages.locator('a[aria-label="Page 6"]').click();
  await page.waitForURL(/page=6/);
  assert.equal(await cards(page).count(), 1, "41 courses: the last page has one");
  assert.equal(await pages.locator('[aria-disabled="true"]:has-text("Next")').count(), 1, "no page after the last");
  await pages.locator('a:has-text("Previous")').click();
  await page.waitForURL(/page=5/);
  assert.match(await page.locator("#courses").innerText(), /Showing 33–40 of 41 courses/);

  await page.goto(`${URL_BASE}/catalogue?fee=ask`);
  await pages.locator('a:has-text("Next")').click();
  await page.waitForURL(/fee=ask&page=2/);
  assert.equal(await cards(page).count(), 5, "the filter is kept on the next page");
  assert.equal(await page.locator("#fee").inputValue(), "ask");

  await page.goto(`${URL_BASE}/catalogue?page=99`);
  assert.match(await page.locator("#courses").innerText(), /Page 6 of 6/, "a page past the end shows the last page");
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
  assert.match(await page.locator(".pick-list label:has(input:checked)").innerText(), /QuickBooks/);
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
