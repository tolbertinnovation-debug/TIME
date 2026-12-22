// Who is active: a green dot and "Active now", how long ago afterwards, and the choice to hide it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, PEOPLE, setUpClass, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); };
const seen = (email) => testDb('SELECT "lastSeenAt", "updatedAt" FROM "user" WHERE email = $1', [email]).then(([r]) => r);

test("set-up: a class with two students", async () => { await setUpClass(ctx); });

test("people see who is active, how long ago others were, and can hide their own status", async () => {
  await testDb('UPDATE "user" SET "lastSeenAt" = NULL');
  const before = await seen(PEOPLE.ben.email);
  const ben = await as(ctx, PEOPLE.ben);
  await ben.goto(`${URL_BASE}/dashboard`);
  for (let i = 0; i < 40 && !(await seen(PEOPLE.ben.email)).lastSeenAt; i++) await ben.waitForTimeout(250);
  const after = await seen(PEOPLE.ben.email);
  assert.ok(after.lastSeenAt, "an open app says it is here");

  const ama = await as(ctx, PEOPLE.ama);
  const openPeople = async () => {
    await ama.goto(`${URL_BASE}/messages`);
    await ama.click('.segmented button:has-text("People")');
  };
  const benRow = ama.locator('.people-list li:has-text("Ben Dolo")');
  await openPeople();
  assert.match(await benRow.textContent(), /Active now/);
  assert.equal(await benRow.locator(".presence-dot").count(), 1);
  assert.match(await ama.locator(".online-count").innerText(), /1 online/);
  await shot(ama, "presence-people");
  await ama.locator('.people-list a:has-text("Ben Dolo")').click();
  await ama.locator('.convo-head:has-text("Active now")').waitFor();
  await shot(ama, "presence-chat");

  await ben.context().close();
  await testDb(`UPDATE "user" SET "lastSeenAt" = (now() AT TIME ZONE 'UTC') - interval '12 minutes' WHERE email = $1`, [PEOPLE.ben.email]);
  await openPeople();
  assert.match(await benRow.textContent(), /Active 12m ago/);
  assert.equal(await benRow.locator(".presence-dot").count(), 0);
  assert.equal(await benRow.locator(".presence-ago").innerText(), "12m");

  const again = await as(ctx, PEOPLE.ben);
  await again.goto(`${URL_BASE}/account/settings`);
  await again.uncheck('input[name="show"]');
  await submit(again, 'section[aria-labelledby="active-h"] button');
  await again.locator('.notice.ok:has-text("hidden")').waitFor();
  await openPeople();
  assert.doesNotMatch(await benRow.textContent(), /Active/);
  assert.equal(await benRow.locator(".presence-dot").count(), 0);
  assert.deepEqual([...ama.problems, ...again.problems], []);
  await again.context().close();
  await ama.context().close();
});
