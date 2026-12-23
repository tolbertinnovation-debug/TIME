// Faults are written down, the administrator is told, and nothing about the person is kept.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ADMIN, as, DESK, PEOPLE, person, signUp, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();

test("a page that fails shows a friendly message and is reported to the administrator", async () => {
  const admin = await as(ctx, ADMIN, DESK);
  await admin.goto(`${URL_BASE}/admin/system`);
  assert.match(await admin.locator("main").innerText(), /Nothing has gone wrong/);

  // Something really breaks: a table goes missing while two visits are made.
  await testDb("ALTER TABLE sponsor RENAME TO sponsor_away");
  try {
    for (let i = 0; i < 2; i++) {
      await admin.goto(`${URL_BASE}/admin/sponsors`);
      await admin.locator('h1:has-text("Something went wrong")').waitFor();
    }
  } finally {
    await testDb("ALTER TABLE sponsor_away RENAME TO sponsor");
  }
  await admin.goto(`${URL_BASE}/admin/system`);
  const row = admin.locator('tr:has-text("/admin/sponsors")');
  assert.match(await row.innerText(), /On the server/);
  if (process.env.SHOT_DIR) await admin.screenshot({ path: `${process.env.SHOT_DIR}/system.png` });
  assert.equal((await testDb("SELECT count FROM app_error WHERE place = '/admin/sponsors'"))[0].count, 2, "the same fault is one line");
  assert.equal((await testDb("SELECT count(*)::int AS n FROM notification WHERE title LIKE '%new problem%'"))[0].n, 1);
  await submit(admin, 'button[aria-label="Mark as fixed: /admin/sponsors"]');
  await admin.locator('p:has-text("Nothing has gone wrong")').waitFor();
  await admin.context().close();
});

test("a fault on someone's phone is reported without saying who", async () => {
  const visitor = await person(ctx);
  assert.equal((await visitor.request.post(`${URL_BASE}/api/client-error`, { headers: { origin: URL_BASE }, data: { path: "/", message: "Broken" } })).status(), 401);
  await signUp(visitor, PEOPLE.ama);
  await visitor.goto(`${URL_BASE}/catalogue/diploma--quickbooks`);
  await Promise.all([
    visitor.waitForResponse((r) => r.url().endsWith("/api/client-error")),
    visitor.evaluate(() => { setTimeout(() => { throw new Error("The menu broke for ama@example.test"); }, 0); }),
  ]);
  const [fault] = await testDb("SELECT source, place, message FROM app_error");
  assert.equal(fault.source, "phone");
  assert.equal(fault.place, "/catalogue/diploma--quickbooks");
  assert.match(fault.message, /The menu broke for \[email\]/);
  assert.equal((await visitor.request.post(`${URL_BASE}/api/client-error`, { headers: { origin: "https://example.com" }, data: { path: "/", message: "Broken" } })).status(), 403);
  await visitor.goto(`${URL_BASE}/admin/system`);
  assert.ok(!visitor.url().includes("/admin/system"), "students cannot open System health");
  await visitor.context().close();
});
