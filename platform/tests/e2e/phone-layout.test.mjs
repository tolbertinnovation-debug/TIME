// On a phone nothing may be hidden at the side: tables become cards, messages and notifications stay
// in sight, and the current section tab is brought into view.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ADMIN, as, DESK, PEOPLE, setUpClass, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const PHONE = { width: 360, height: 740 };
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/p-${name}.png` }); };
let classId;

// Everything a person can press or fill in lies within the screen, and no table scrolls sideways.
async function fits(page, path) {
  await page.goto(`${URL_BASE}${path}`);
  await page.waitForLoadState("networkidle").catch(() => {});
  const found = await page.evaluate(() => {
    const wide = [...document.querySelectorAll(".table-wrap")].filter((w) => w.querySelector("thead th:nth-child(3)") && w.scrollWidth > w.clientWidth + 1).map(() => "a table scrolls sideways");
    const out = [...document.querySelectorAll("main :is(button, a, input, select):not(.subnav *, .skip)")].filter((e) => e.checkVisibility() && (e.getBoundingClientRect().right > innerWidth + 1)).map((e) => `off the screen: ${e.textContent || e.name}`);
    const bare = [...document.querySelectorAll("main tbody td[data-label]")].length === 0 && document.querySelector("main thead th:nth-child(3)") && document.querySelector("main tbody td:nth-child(3)") ? ["cells have no labels"] : [];
    return [...wide, ...out, ...bare];
  });
  await shot(page, path.replace(classId, "ID").replace(/\W+/g, "_"));
  return found.map((f) => `${path} ${f}`);
}

test("on a phone, every table fits the screen as cards", async () => {
  classId = await setUpClass(ctx);
  const [{ courseId }] = await testDb('SELECT "courseId" FROM course_class WHERE id = $1', [classId]);
  await testDb(`INSERT INTO module (id, "courseId", title, sort) VALUES ('m1', $1, 'Week 1', 0)`, [courseId]);
  await testDb(`INSERT INTO lesson (id, "moduleId", title, body, kind, status, sort, "publishedAt", "updatedAt") VALUES ('l1', 'm1', 'The cash book', 'Write every sale.', 'ONLINE', 'PUBLISHED', 0, now(), now())`);
  const [admin, leo, ama] = await Promise.all([as(ctx, ADMIN, PHONE), as(ctx, PEOPLE.lecturer, PHONE), as(ctx, PEOPLE.ama, PHONE)]);
  const walk = async (page, paths) => { const all = []; for (const p of paths) all.push(...await fits(page, p)); return all; };
  const found = await Promise.all([
    walk(admin, ["/admin", "/admin/users", "/admin/classes", `/admin/classes/${classId}`, "/admin/setup", "/admin/activity", "/admin/certificates", "/admin/evaluations", "/admin/sponsors", "/admin/support", "/finance/students", "/finance/refunds"]),
    walk(leo, [`/teach/${classId}`, `/teach/${classId}/content`, `/teach/${classId}/sessions`, `/teach/${classId}/assessments`, `/teach/${classId}/gradebook`]),
    walk(ama, ["/apply", "/fees", "/transcript"]),
  ]);
  assert.deepEqual(found.flat(), []);

  // The log stays short enough to read through.
  await admin.goto(`${URL_BASE}/admin/activity`);
  const entry = await admin.evaluate(() => { const rows = [...document.querySelectorAll("main tbody tr")]; return rows.reduce((n, r) => n + r.offsetHeight, 0) / rows.length; });
  assert.ok(entry < 100, `an entry takes ${entry}px`);

  // The tab of the page you are on is brought into view.
  await admin.goto(`${URL_BASE}/admin/activity`);
  await admin.waitForFunction(() => { const r = document.querySelector('.subnav [aria-current="page"]').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; });
  for (const p of [admin, leo]) { assert.deepEqual(p.problems, []); await p.context().close(); }

  // Messages and notifications are in sight, with their counts; on a computer they stay in the menu.
  await ama.goto(`${URL_BASE}/dashboard`);
  const box = await ama.locator('.account a[href="/notifications"]').boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 360 && box.width >= 40);
  assert.match(await ama.locator('.account a[href="/notifications"]').innerText(), /Notifications, \d+ unread/);
  await ama.locator('.account a[href="/messages"]').click();
  await ama.waitForURL("**/messages");
  assert.deepEqual(ama.problems, []);
  await ama.context().close();
  const desk = await as(ctx, PEOPLE.ama, DESK);
  assert.equal(await desk.locator('.account a[href="/messages"]').isVisible(), false);
  assert.equal(await desk.locator('.navbar a[href="/messages"]').isVisible(), true);
  await desk.context().close();
});
