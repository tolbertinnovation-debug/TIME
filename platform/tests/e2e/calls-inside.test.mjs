// Calls inside the platform, with a real LiveKit server on this machine and pretend microphones and
// cameras. It needs LIVEKIT_SERVER (the program's path), and a build made with CALL_TEST_SERVER.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { networkInterfaces } from "node:os";
import { after, before, test } from "node:test";
import { ADMIN, as, DESK, PEOPLE, setUpClass, testDb, URL_BASE, useApp } from "./helpers.mjs";

const server = process.env.LIVEKIT_SERVER;
const skip = server ? false : "LIVEKIT_SERVER is not set";
let livekit, log = "";
// Browsers send sound and picture from this machine's own address, so LiveKit answers there and not on 127.0.0.1.
const address = Object.values(networkInterfaces()).flat().find((n) => n.family === "IPv4" && !n.internal)?.address ?? "127.0.0.1";
if (server) before(() => {
  livekit = spawn(server, ["--dev", "--bind", "0.0.0.0", "--node-ip", address], { stdio: ["ignore", "pipe", "pipe"] });
  for (const out of [livekit.stdout, livekit.stderr]) out.on("data", (d) => { log = (log + d).slice(-60_000); });
});
// When something fails, what LiveKit said is part of the answer.
if (server) after(() => { livekit?.kill(); if (process.env.CI) console.log(log.split("\n").filter((l) => !l.includes("DEBUG") || /ice|candidate/i.test(l)).map((l) => l.slice(0, 400)).join("\n")); });
const ctx = server ? useApp({ LIVEKIT_URL: "ws://localhost:7880", LIVEKIT_API_KEY: "devkey", LIVEKIT_API_SECRET: "secret" }, { browserArgs: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] }) : {};
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); };
const idOf = async (p) => (await testDb('SELECT id FROM "user" WHERE email = $1', [p.email]))[0].id;
const open = async () => (await testDb('SELECT count(*)::int AS n FROM class_call WHERE "endedAt" IS NULL'))[0].n;
// Sound or picture is really arriving from the other person.
const receiving = (page, kind) => page.waitForFunction((k) => {
  const els = [...document.querySelectorAll(k === "audio" ? ".call-screen audio" : ".call-people li:not(.mine) video")];
  return els.some((el) => el.currentTime > 0.3 && el.srcObject?.getTracks().some((t) => t.readyState === "live" && !t.muted));
}, kind, { timeout: 25_000 }).catch(async (e) => { throw new Error(`${kind} did not arrive. The screen says: ${await page.locator("body").innerText()}`, { cause: e }); });
let classId;

test("one person calls another: it rings, they answer, talk and turn on the camera", { skip }, async () => {
  classId = await setUpClass(ctx);
  const ama = await as(ctx, PEOPLE.ama), ben = await as(ctx, PEOPLE.ben);
  await ben.goto(`${URL_BASE}/catalogue`);
  await ama.goto(`${URL_BASE}/people/${await idOf(PEOPLE.ben)}`);
  await ama.click('button:has-text("Voice call")');
  await ama.waitForURL(/\/call\//);
  await ama.locator('.call-screen:has-text("Calling"), .call-over').waitFor();
  assert.match(await ama.locator(".call-screen").innerText(), /Calling/);
  await shot(ama, "in-calling");
  await ben.locator('.ringer:has-text("Ama Kollie")').waitFor({ timeout: 20_000 });
  await shot(ben, "in-ringing");
  await ben.click('.ringer button[title="Answer"]');
  await Promise.all([receiving(ama, "audio"), receiving(ben, "audio")]);
  assert.match(await ama.locator(".call-people").innerText(), /Ben Dolo/);
  await ama.click('button[title="Turn camera on"]');
  await receiving(ben, "video");
  await shot(ben, "in-video");
  await ben.click('button[title="Turn microphone off"]');
  await ama.locator('.call-people li:not(.mine):has-text("microphone off")').waitFor();
  // One hangs up: it is over for both, and nothing is left ringing.
  await ben.click('button[title="End call"]');
  await ben.waitForURL(/\/messages\//);
  await ama.locator('.call-over:has-text("The call has ended")').waitFor();
  await shot(ama, "in-over");
  assert.equal(await open(), 0);
  assert.deepEqual([...ama.problems, ...ben.problems], []);

  // Declining tells the caller at once.
  await ama.click('a:has-text("Back to the chat")');
  await ama.click('summary[title="Call Ben Dolo"]');
  assert.doesNotMatch(await ama.locator(".room-panel").innerText(), /Jitsi/);
  await ama.click('.room-panel button:has-text("Video call")');
  await ama.locator('.call-screen:has-text("Calling")').waitFor();
  await ben.click('.ringer button[title="Decline"]', { timeout: 20_000 });
  await ama.locator('.call-over:has-text("could not take your call")').waitFor();
  assert.equal(await open(), 0);
  // An old link opens nothing.
  const [{ id }] = await testDb('SELECT id FROM class_call ORDER BY "startedAt" DESC LIMIT 1');
  await ben.goto(`${URL_BASE}/call/${id}`);
  await ben.locator('h1:has-text("This call is over")').waitFor();
  for (const p of [ama, ben]) await p.context().close();
});

test("a class call: students join quietly, others are kept out, and staff end it for everyone", { skip }, async () => {
  const leo = await as(ctx, PEOPLE.lecturer, DESK), ama = await as(ctx, PEOPLE.ama), ben = await as(ctx, PEOPLE.ben);
  await leo.goto(`${URL_BASE}/classroom/${classId}`);
  await leo.click('summary[title="Call the class"]');
  await leo.click('.room-panel button:has-text("Video call")');
  await leo.waitForURL(/\/call\//);
  const call = leo.url();
  await ama.click('.ringer button[title="Answer"]', { timeout: 20_000 });
  await receiving(ama, "video");
  await receiving(ama, "audio");
  assert.equal(await ama.locator('button[title="Turn microphone on"]').count(), 1, "a student joins with the microphone off");
  assert.equal(await ama.locator('button:has-text("End for everyone")').count(), 0);
  // Ben joins from the chat instead.
  await ben.goto(`${URL_BASE}/classroom/${classId}`);
  await ben.click('.room-call a:has-text("Join")');
  await leo.locator('.call-people li').nth(2).waitFor();
  await ama.click('button[title="Turn microphone on"]');
  await receiving(leo, "audio");
  await shot(leo, "in-class");
  await shot(ama, "in-class-phone");

  // Someone outside the class cannot get in, even with the link.
  const rita = await as(ctx, PEOPLE.registrar);
  await rita.goto(call);
  await rita.locator('h1:has-text("This call is over")').waitFor();

  // A student leaving does not end it; the lecturer ending it does.
  await ben.click('button[title="Leave call"]');
  await ben.waitForURL(/\/classroom\//);
  await leo.waitForFunction(() => document.querySelectorAll(".call-people li").length === 2);
  assert.equal(await open(), 1);
  await leo.click('button:has-text("End for everyone")');
  await ama.locator('.call-over:has-text("The call has ended")').waitFor();
  assert.equal(await open(), 0);
  assert.deepEqual([...leo.problems, ...ama.problems, ...ben.problems], []);

  const admin = await as(ctx, ADMIN);
  await admin.goto(`${URL_BASE}/admin/system`);
  assert.match(await admin.locator("main").innerText(), /Calls: working inside TIME Learning/);
  for (const p of [leo, ama, ben, rita, admin]) await p.context().close();
});
