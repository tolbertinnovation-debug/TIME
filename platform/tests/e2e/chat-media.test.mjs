// Photos and voice notes in chats: sent from the message box, seen and heard only by people in the chat.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ADMIN, as, DESK, PEOPLE, setUpClass, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
let classId;
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); };
const APP = (version) => `Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile TIMELearningApp/${version}`;

// A microphone that hears a steady tone, so recording works with no hardware.
async function inApp(creds, version = "1.0.4") {
  const page = await as(ctx, creds);
  await page.addInitScript((ua) => {
    Object.defineProperty(navigator, "userAgent", { get: () => ua });
    navigator.mediaDevices.getUserMedia = async () => {
      const audio = new AudioContext();
      const tone = audio.createOscillator();
      const out = audio.createMediaStreamDestination();
      tone.connect(out);
      tone.start();
      return out.stream;
    };
  }, APP(version));
  return page;
}

async function pickPhoto(page) {
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 2400; c.height = 1600;
    const g = c.getContext("2d");
    g.fillStyle = "#5d7f2e"; g.fillRect(0, 0, 2400, 1600);
    g.fillStyle = "#f1d78f"; g.beginPath(); g.arc(1200, 800, 500, 0, 7); g.fill();
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.setInputFiles('input[aria-label="Choose a photo"]', { name: "class.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await page.locator(".media-preview").waitFor();
}

async function recordVoice(page) {
  await page.click('button[aria-label="Record a voice note"]');
  await page.locator(".rec-bar").waitFor();
  await page.waitForTimeout(2200);
  await page.locator(".rec-wave i").nth(5).waitFor();
  await shot(page, "recording");
  await page.click('button[aria-label="Stop and listen first"]');
  await page.locator(".media-listen .att-voice").waitFor();
}

const fileOf = (kind) => testDb("SELECT id, mime, octet_length(data) AS size, seconds, wave FROM chat_file WHERE kind = $1 ORDER BY \"createdAt\" DESC LIMIT 1", [kind]).then(([r]) => r);

test("set-up: a class with two students", async () => { classId = await setUpClass(ctx); });

test("a photo and a voice note in a private chat", async () => {
  const ama = await inApp(PEOPLE.ama);
  await ama.goto(`${URL_BASE}/messages`);
  await ama.click('.segmented button:has-text("People")');
  await ama.click('.people-list a:has-text("Ben Dolo")');
  await ama.waitForURL(/\/messages\/with\//);
  // The first message of a new chat can be a photo.
  await pickPhoto(ama);
  await ama.click('button:has-text("Send photo")');
  await ama.waitForURL(/\/messages\/(?!with)[^/]+#latest$/);
  await ama.locator(".bubble.mine .att-photo img").waitFor();
  const photo = await fileOf("photo");
  assert.equal(photo.mime, "image/jpeg");
  assert.ok(photo.size < 900_000);
  assert.equal(await ama.locator(".att-photo img").evaluate((img) => img.decode().then(() => img.naturalWidth)), 1280, "made smaller before sending");

  await recordVoice(ama);
  await shot(ama, "voice-ready");
  await ama.click('button:has-text("Send voice note")');
  await ama.locator(".bubble.mine .att-voice").waitFor();
  const voice = await fileOf("voice");
  assert.match(voice.mime, /^audio\//);
  assert.ok(voice.seconds >= 1);
  assert.match(voice.wave, /^[0-9]{36}$/);
  await ama.click(".bubble .att-play");
  await ama.locator('.bubble .att-play[aria-label="Pause"]').waitFor();
  await ama.click(".bubble .att-speed");
  assert.equal(await ama.locator(".bubble .att-speed").innerText(), "1.5×");
  await ama.click(".bubble .att-play");
  // Sliding along the wave moves to that moment.
  await ama.locator(".bubble .att-wave input").fill("1");
  await ama.waitForFunction(() => Math.abs(document.querySelector(".bubble audio").currentTime - 1) < 0.3);
  await shot(ama, "media-private");

  // With nothing typed the end button records; typing turns it into send.
  assert.equal(await ama.locator(".composer .send").isVisible(), false);
  await ama.fill("#reply", "x");
  assert.equal(await ama.locator(".composer .send").isVisible(), true);
  assert.equal(await ama.locator(".mic-btn").isVisible(), false);
  await ama.fill("#reply", "");
  // A recording can be thrown away, or sent with one tap.
  const count = () => testDb("SELECT count(*)::int AS n FROM chat_file WHERE kind = 'voice'").then(([r]) => r.n);
  await ama.click(".mic-btn");
  await ama.click('button[aria-label="Delete the recording"]');
  await ama.locator(".rec-bar").waitFor({ state: "hidden" });
  assert.equal(await count(), 1);
  await ama.click(".mic-btn");
  await ama.waitForTimeout(1500);
  await ama.click('button[aria-label="Send the voice note"]');
  await ama.locator(".bubble .att-voice").nth(1).waitFor();
  assert.equal(await count(), 2);

  await ama.click(".att-photo");
  await ama.locator(".att-full img").waitFor();
  await ama.click('.att-full button[aria-label="Close"]');
  assert.equal(await ama.locator(".att-full").count(), 0);
  assert.deepEqual(ama.problems, []);

  const ben = await as(ctx, PEOPLE.ben);
  await ben.goto(`${URL_BASE}/messages`);
  await ben.locator('.inbox a:has-text("Voice message")').waitFor();
  assert.equal((await ben.request.get(`${URL_BASE}/api/chat-file/${voice.id}`)).status(), 200);
  const piece = await ben.request.get(`${URL_BASE}/api/chat-file/${voice.id}`, { headers: { Range: "bytes=0-9" } });
  assert.equal(piece.status(), 206);
  assert.equal((await piece.body()).length, 10);
  // Nobody outside the chat, signed in or not, can open the files.
  const dean = await as(ctx, PEOPLE.dean);
  assert.equal((await dean.request.get(`${URL_BASE}/api/chat-file/${photo.id}`)).status(), 404);
  assert.equal((await fetch(`${URL_BASE}/api/chat-file/${photo.id}`)).status, 401);
  await Promise.all([ama, ben, dean].map((p) => p.context().close()));
});

test("photos and voice notes in the class chat and the Community, removed with their message", async () => {
  const ama = await inApp(PEOPLE.ama);
  await ama.goto(`${URL_BASE}/classroom/${classId}`);
  await pickPhoto(ama);
  await ama.click('button:has-text("Send photo")');
  await ama.locator(".room-log .att-photo").waitFor();
  const photo = await fileOf("photo");
  await ama.goto(`${URL_BASE}/community`);
  await recordVoice(ama);
  await ama.click('button:has-text("Send voice note")');
  await ama.locator(".room-log .att-voice").waitFor();
  await shot(ama, "media-community");

  const ben = await as(ctx, PEOPLE.ben);
  assert.equal((await ben.request.get(`${URL_BASE}/api/chat-file/${photo.id}`)).status(), 200);
  const dean = await as(ctx, PEOPLE.dean);
  await testDb('UPDATE class_chat_message SET "hiddenAt" = now() WHERE "fileId" = $1', [photo.id]);
  assert.equal((await ben.request.get(`${URL_BASE}/api/chat-file/${photo.id}`)).status(), 404, "a removed photo is not handed out");
  await ama.goto(`${URL_BASE}/classroom/${classId}`);
  await ama.locator('.room-removed').waitFor();
  assert.equal(await ama.locator(".room-log .att-photo").count(), 0);
  await Promise.all([ama, ben, dean].map((p) => p.context().close()));
});

test("the server checks what is sent, and who sends it", async () => {
  const dean = await as(ctx, PEOPLE.dean);
  await dean.goto(`${URL_BASE}/messages`);
  const before = (await testDb("SELECT count(*)::int AS n FROM chat_file"))[0].n;
  const send = (fields, bytes, headers = { origin: URL_BASE }) => dean.request.post(`${URL_BASE}/api/chat-media`, { headers, multipart: { ...fields, file: { name: "f", mimeType: "image/jpeg", buffer: bytes } } });
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200)]);
  assert.equal((await send({ kind: "photo", target: "community" }, Buffer.from("<script>".repeat(40)))).status(), 400, "not a photo");
  assert.equal((await send({ kind: "photo", target: "class", to: classId }, jpeg)).status(), 403, "not their class");
  assert.equal((await send({ kind: "photo", target: "community" }, jpeg, { origin: "https://example.com" })).status(), 403);
  const [me] = await testDb('SELECT id FROM "user" WHERE email = $1', [PEOPLE.dean.email]);
  assert.equal((await send({ kind: "photo", target: "person", to: me.id }, jpeg)).status(), 403);
  assert.equal((await testDb("SELECT count(*)::int AS n FROM chat_file"))[0].n, before, "a refused file is not kept");
  await dean.context().close();
});

test("an older app says how to get voice notes", async () => {
  const ama = await inApp(PEOPLE.ama, "1.0.3");
  await ama.goto(`${URL_BASE}/community`);
  await ama.click('button[aria-label="Record a voice note"]');
  await ama.locator('.media-tray a:has-text("1.0.4")').waitFor();
  await ama.context().close();
});
