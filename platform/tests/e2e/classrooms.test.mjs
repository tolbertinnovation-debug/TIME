// The system administrator sees every classroom in one place: what is in it, and what happened last.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ADMIN, as, DESK, PEOPLE, setUpClass, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true }); };

test("an administrator opens every classroom and its materials from one page", async () => {
  const id = await setUpClass(ctx);
  const [{ courseId }] = await testDb('SELECT "courseId" FROM course_class WHERE id = $1', [id]);
  await testDb(`INSERT INTO module (id, "courseId", title, sort) VALUES ('m1', $1, 'Week 1', 0)`, [courseId]);
  await testDb(`INSERT INTO lesson (id, "moduleId", title, body, kind, status, sort, "publishedAt", "updatedAt") VALUES ('l1', 'm1', 'The cash book', 'Write every sale.', 'ONLINE', 'PUBLISHED', 0, now(), now()), ('l2', 'm1', 'The ledger', 'Coming soon.', 'ONLINE', 'DRAFT', 1, NULL, now())`);
  await testDb(`INSERT INTO lesson_file (id, "lessonId", kind, name, mime, size, ready) VALUES ('f1', 'l1', 'document', 'Cash book sheet.pdf', 'application/pdf', 1000, true)`);
  const say = (table, extra, body, who) => testDb(`INSERT INTO ${table} (id, "classId", "authorId", body${extra ? ', "updatedAt"' : ""}) SELECT $1, $2, id, $3${extra ? ", now()" : ""} FROM "user" WHERE email = $4`, [`x-${table}`, id, body, who.email]);
  await say("class_chat_message", true, "Good morning class, who has the notes?", PEOPLE.ama);
  await say("post", false, "What is a trial balance?", PEOPLE.ben);

  const admin = await as(ctx, ADMIN);
  await admin.click('.quick-links a:has-text("Classrooms")');
  await admin.waitForURL("**/admin/classrooms");
  const card = admin.locator(".room-cards > li");
  assert.equal(await card.count(), 1, "empty classes are left out at first");
  assert.match(await card.innerText(), /QuickBooks[\s\S]*Leo Lecturer[\s\S]*1 message[\s\S]*1 lesson, 1 draft, 1 file[\s\S]*2 enrolled/);
  const latest = await admin.locator(".happenings").innerText();
  assert.match(latest, /Class chat · QuickBooks[\s\S]*Ama Kollie: Good morning class/);
  assert.match(latest, /Ben Dolo: What is a trial balance\?/);
  assert.match(latest, /Cash book sheet\.pdf, in The cash book/);
  await shot(admin, "classrooms");

  // Every way into the classroom opens.
  const links = await card.locator(".room-links a").evaluateAll((a) => a.map((x) => x.getAttribute("href")));
  assert.equal(links.length, 6);
  const news = await admin.locator(".happenings a").evaluateAll((a) => a.map((x) => x.getAttribute("href").split("#")[0]));
  for (const href of new Set([...links, ...news])) {
    assert.equal((await admin.goto(URL_BASE + href)).status(), 200, href);
    assert.equal(new URL(admin.url()).pathname, new URL(URL_BASE + href).pathname, `${href} opens`);
  }
  await admin.goto(`${URL_BASE}/classroom/${id}`);
  assert.match(await admin.locator("main").innerText(), /who has the notes/);

  await admin.goto(`${URL_BASE}/admin/classrooms`);
  await admin.click('a:has-text("Show every class")');
  await admin.waitForURL(/every=1/);
  assert.equal(await card.count(), 10);
  await admin.fill("#q", "leo lecturer");
  await submit(admin, 'form[role=search] button');
  assert.equal(await card.count(), 1, "a class is found by its lecturer");
  assert.deepEqual(admin.problems, []);
  await admin.context().close();
});

test("nobody else has the page, and private messages are not on it", async () => {
  for (const who of [PEOPLE.registrar, PEOPLE.lecturer, PEOPLE.ama]) {
    const page = await as(ctx, who, DESK);
    await page.goto(`${URL_BASE}/admin/classrooms`);
    assert.equal(new URL(page.url()).pathname, "/dashboard", who.name);
    assert.equal(await page.locator('a[href="/admin/classrooms"]').count(), 0);
    await page.context().close();
  }
  const leo = await as(ctx, PEOPLE.lecturer);
  const [{ id: ama }] = await testDb('SELECT id FROM "user" WHERE email = $1', [PEOPLE.ama.email]);
  await leo.goto(`${URL_BASE}/messages/new?to=${ama}`);
  await leo.fill("textarea", "A private word about your fees.");
  await submit(leo, 'main form button[type=submit]');
  await leo.waitForURL(/\/messages\/[^/]+$/);
  const thread = new URL(leo.url()).pathname;
  await leo.context().close();
  const admin = await as(ctx, ADMIN);
  await admin.goto(`${URL_BASE}/admin/classrooms`);
  assert.ok(!(await admin.locator("main").innerText()).includes("A private word"));
  assert.notEqual((await admin.goto(URL_BASE + thread)).status(), 200, "a private conversation does not open for others");
  await admin.context().close();
});
