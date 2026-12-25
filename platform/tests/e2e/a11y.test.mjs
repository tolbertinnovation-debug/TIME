// Every main page of TIME Learning must pass the automatic accessibility checks (WCAG 2.1 A and AA),
// so people using screen readers, zoom or a keyboard can use it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { ADMIN, as, DESK, PEOPLE, person, setUpClass, URL_BASE, useApp, testDb } from "./helpers.mjs";

const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const ctx = useApp();
const PHONE = { width: 390, height: 844 };
let classId;

// The pages of one person, checked in one browser; every problem found is reported together.
async function check(page, paths) {
  const found = [];
  for (const path of paths) {
    await page.goto(`${URL_BASE}${path}`);
    await page.waitForLoadState("networkidle").catch(() => {});
    // Evaluated directly, so the page's security headers do not stop the checker.
    await page.evaluate(axe);
    const violations = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }))
      .violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}${v.nodes.length > 3 ? ` +${v.nodes.length - 3} more` : ""}`));
    found.push(...violations.map((v) => `${path} [${page.viewportSize().width}px] ${v}`));
  }
  await page.context().close();
  return found;
}

test("set-up: a class with two students", async () => { classId = await setUpClass(ctx); });

for (const [size, viewport] of [["phone", PHONE], ["desktop", DESK]]) {
  test(`pages anyone can open, on a ${size}`, async () => {
    assert.deepEqual(await check(await person(ctx, viewport), ["/sign-in", "/sign-up", "/catalogue", "/catalogue/diploma--quickbooks", "/verify", "/account-deletion", "/no-such-page"]), []);
  });

  test(`a student's pages, on a ${size}`, async () => {
    const page = await as(ctx, PEOPLE.ama, viewport);
    assert.deepEqual(await check(page, ["/dashboard", "/my-classes", "/fees", "/certificates", "/apply", "/help", "/community", "/messages", "/messages/new", "/notifications", "/people", "/account/settings", `/classroom/${classId}`, `/learn/${classId}`]), []);
  });

  test(`an administrator's pages, on a ${size}`, async () => {
    const page = await as(ctx, ADMIN, viewport);
    assert.deepEqual(await check(page, ["/dashboard", "/admin", "/admin/classrooms", "/admin/users", `/admin/users/${(await testDb('SELECT id FROM "user" WHERE role = \'STUDENT\' LIMIT 1'))[0].id}`, "/admin/classes", "/admin/approvals", "/admin/setup", "/admin/activity", "/admin/system", "/admin/support", "/finance", "/finance/students"]), []);
  });
}
