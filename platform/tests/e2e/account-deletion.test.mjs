import { test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, DESK, PEOPLE, URL_BASE, as, makeStaff, person, signIn, signUp, submit, testDb, useApp } from "./helpers.mjs";

const ctx = useApp();
const ama = PEOPLE.ama;
let ticketUrl = "";

test("anyone can read how to delete an account, and the Android app link file is served", async () => {
  const page = await person(ctx);
  await page.goto(`${URL_BASE}/sign-in`);
  await page.click('footer a:has-text("Delete your account")');
  await page.waitForURL("**/account-deletion");
  const text = await page.locator("main").innerText();
  assert.match(text, /How to ask[\s\S]*What is deleted[\s\S]*What is kept/);
  assert.equal(await page.locator('main a:has-text("Sign in to ask")').count(), 1);
  assert.deepEqual(page.problems, []);
  await page.context().close();

  const res = await fetch(`${URL_BASE}/.well-known/assetlinks.json`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /json/);
  const [statement] = await res.json();
  assert.equal(statement.target.package_name, "org.timeliberia.learn");
  assert.ok(statement.target.sha256_cert_fingerprints.every((f) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f)));
});

test("a student asks for their account to be deleted, once", async () => {
  await makeStaff(ctx, PEOPLE.registrar, "REGISTRAR");
  const page = await person(ctx);
  await signUp(page, ama);
  await page.goto(`${URL_BASE}/account/settings`);
  await page.fill("#phone", "+231 777 555 010");
  await submit(page, 'button:has-text("Save phone number")');
  await page.fill("#reason", "I have finished my training.");
  await page.check('input[name="confirm"]');
  await submit(page, 'button:has-text("Ask to delete my account")');
  await page.waitForURL("**/help/**");
  ticketUrl = page.url().split("?")[0];
  assert.match(await page.locator(".notice.ok").innerText(), /will delete your account/);
  assert.match(await page.locator("main").innerText(), /Please delete my TIME Learning account\.\s+Reason: I have finished my training\./);
  assert.equal(await page.locator('button:has-text("Delete the account")').count(), 0, "the student cannot erase it themselves");

  // Asking again leads back to the same request.
  await page.goto(`${URL_BASE}/account/settings`);
  await page.check('input[name="confirm"]');
  await submit(page, 'button:has-text("Ask to delete my account")');
  await page.waitForURL("**/help/**");
  assert.equal(page.url().split("?")[0], ticketUrl);
  assert.match(await page.locator(".notice.ok").innerText(), /already asked/);
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

test("the registrar sees the request but only an administrator can delete the account", async () => {
  const registrar = await as(ctx, PEOPLE.registrar, DESK);
  await registrar.goto(ticketUrl);
  assert.match(await registrar.locator("main").innerText(), /Please delete my account/);
  assert.equal(await registrar.locator('button:has-text("Delete the account")').count(), 0);
  await registrar.context().close();

  const admin = await as(ctx, ADMIN, DESK);
  await admin.goto(ticketUrl);
  await admin.check('form:has(button:has-text("Delete the account")) input[name="confirm"]');
  await submit(admin, 'button:has-text("Delete the account")');
  assert.match(await admin.locator(".notice.ok").innerText(), /Ama Kollie's account has been deleted/);
  assert.match(await admin.locator("main").innerText(), /Closed[\s\S]*This account has been deleted/);
  assert.equal(await admin.locator('button:has-text("Delete the account")').count(), 0, "it cannot be deleted twice");

  await admin.goto(`${URL_BASE}/admin/users?q=Ama`);
  assert.match(await admin.locator("main").innerText(), /No accounts match/);
  await admin.goto(`${URL_BASE}/admin/users?q=Deleted`);
  assert.match(await admin.locator("tbody").innerText(), /Deleted account\s+No email or phone[\s\S]*Suspended/);
  assert.deepEqual(admin.problems, []);
  await admin.context().close();

  const [row] = await testDb(`SELECT name, email, phone, "phoneKey", status, (SELECT count(*) FROM account a WHERE a."userId" = u.id)::int AS logins FROM "user" u WHERE name = 'Deleted account'`);
  assert.equal(row.phone, null);
  assert.equal(row.phoneKey, null);
  assert.equal(row.status, "SUSPENDED");
  assert.equal(row.logins, 0);
  assert.doesNotMatch(row.email, /ama/i);

  const page = await person(ctx);
  await signIn(page, ama);
  assert.equal(new URL(page.url()).pathname, "/sign-in", "the old sign-in no longer works");
  await page.context().close();
});
