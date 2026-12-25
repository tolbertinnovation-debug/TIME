// Photos, documents, videos and recordings in lessons: added in the TIME Assistant or on the lesson
// page, and opened only by people who may read the lesson.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { as, PEOPLE, person, setUpClass, signUp, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

// No Grandpa AI answers at this address: the platform must manage by itself.
const ctx = useApp({ GRANDPA_API_KEY: "gpa_test_key", GRANDPA_API_URL: "http://localhost:3999/v1" });
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); };
const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(5000, 32)]);
// Larger than one part, so it is sent in pieces. LESSON_VIDEO may name a real one, to play it.
const VIDEO = process.env.LESSON_VIDEO ? readFileSync(process.env.LESSON_VIDEO) : Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from(Array.from({ length: 4_000_000 }, (_, i) => (i * 7) % 251))]);
const STRANGER = { name: "Sia Stranger", email: "sia@example.test", password: "student-password-3" };
let classId, lessonId;
const ids = async () => Object.fromEntries((await testDb('SELECT kind, id FROM lesson_file WHERE "lessonId" = $1', [lessonId])).map((r) => [r.kind, r.id]));
const statusOf = (page, id) => page.evaluate((u) => fetch(u, { cache: "no-store" }).then((r) => r.status), `/api/lesson-file/${id}`);

async function lecturer() {
  const leo = await as(ctx, PEOPLE.lecturer);
  await leo.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const audio = new AudioContext(), tone = audio.createOscillator(), out = audio.createMediaStreamDestination();
      tone.connect(out);
      tone.start();
      return out.stream;
    };
  });
  return leo;
}
const photoOf = async (page) => Buffer.from(await page.evaluate(() => {
  const c = document.createElement("canvas");
  c.width = 1600; c.height = 900;
  const g = c.getContext("2d");
  g.fillStyle = "#5d7f2e"; g.fillRect(0, 0, 1600, 900);
  g.fillStyle = "#f1d78f"; g.beginPath(); g.arc(800, 450, 300, 0, 7); g.fill();
  return c.toDataURL("image/png").split(",")[1];
}), "base64");

test("a lecturer adds a photo, a document, a video and a recording in the chat, and they become a lesson", async () => {
  classId = await setUpClass(ctx);
  const leo = await lecturer();
  await leo.goto(`${URL_BASE}/dashboard`);
  await leo.click(".sa-launch");
  const add = () => leo.click(".sa-add");
  await add();
  await shot(leo, "files-menu");
  await leo.setInputFiles('.sa-files input[aria-label="Choose a document"]', { name: "virus.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(500, 60) });
  await leo.locator('.sa-files .notice.error:has-text("Choose a PDF")').waitFor();
  await add();
  await leo.setInputFiles('.sa-files input[aria-label="Choose a photo"]', { name: "receipt.png", mimeType: "image/png", buffer: await photoOf(leo) });
  await add();
  await leo.setInputFiles('.sa-files input[aria-label="Choose a document"]', { name: "Keeping records.pdf", mimeType: "application/pdf", buffer: PDF });
  await add();
  await leo.setInputFiles('.sa-files input[aria-label="Choose a video"]', { name: "How to file.webm", mimeType: "video/webm", buffer: VIDEO });
  await add();
  await leo.click('.sa-files button:has-text("Record voice")');
  await leo.locator(".rec-bar").waitFor();
  await leo.waitForTimeout(1500);
  await shot(leo, "files-recording");
  await leo.click('button[aria-label="Add the recording"]');
  await leo.waitForFunction(() => document.querySelectorAll(".added-files li").length === 4 && !document.querySelector(".added-files").textContent.includes("Sending"));
  await shot(leo, "files-added");
  await leo.fill("#sa-input", "Create a lesson about keeping records with these files");
  await leo.click(".sa-form button[type=submit]");
  await leo.locator('.sa-task button:has-text("Save the lesson")').waitFor();
  assert.equal(await leo.inputValue(".sa-task input[name=title]"), "Keeping records");
  assert.equal(await leo.locator(".sa-task .added-files li").count(), 4);
  await leo.waitForTimeout(600);
  await shot(leo, "files-form");
  await leo.selectOption(".sa-task select[name=publish]", "no");
  await leo.click('.sa-task button:has-text("Save the lesson")');
  await leo.locator('.sa-task.done:has-text("Lesson saved as a draft")').waitFor();
  [{ id: lessonId }] = await testDb("SELECT id FROM lesson WHERE title = 'Keeping records'");
  const files = await ids();
  assert.deepEqual(Object.keys(files).sort(), ["document", "photo", "video", "voice"]);
  assert.deepEqual(leo.problems, []);
  await leo.context().close();
});

test("only people who may read the lesson can open its files", async () => {
  const files = await ids();
  const ama = await as(ctx, PEOPLE.ama);
  assert.equal(await statusOf(ama, files.photo), 404, "a draft's files are not for students");
  await testDb("UPDATE lesson SET status = 'PUBLISHED', \"publishedAt\" = now() WHERE id = $1", [lessonId]);
  await ama.goto(`${URL_BASE}/learn/${classId}/${lessonId}`);
  const photo = ama.locator(".lesson-files figure img");
  await photo.scrollIntoViewIfNeeded();
  assert.equal(await photo.evaluate((img) => img.decode().then(() => img.naturalWidth)), 1280);
  assert.equal(await ama.locator(".lesson-doc").getAttribute("download"), "Keeping records.pdf");
  // The video arrives whole, in pieces and all at once.
  const got = await ama.evaluate(async (u) => {
    const whole = new Uint8Array(await (await fetch(u, { cache: "no-store" })).arrayBuffer());
    const from = 3 * 1024 * 1024 - 10;
    const piece = await fetch(u, { cache: "no-store", headers: { Range: `bytes=${from}-` } });
    const bytes = new Uint8Array(await piece.arrayBuffer());
    const next = new Uint8Array(await (await fetch(u, { cache: "no-store", headers: { Range: `bytes=${from + 10}-${from + 19}` } })).arrayBuffer());
    const digest = await crypto.subtle.digest("SHA-256", whole);
    return { size: whole.length, status: piece.status, range: piece.headers.get("content-range"), same: bytes.every((b, i) => b === whole[from + i]) && next.every((b, i) => b === whole[from + 10 + i]), next: next.length, hash: [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("") };
  }, `/api/lesson-file/${files.video}`);
  const { createHash } = await import("node:crypto");
  assert.deepEqual(got, { size: VIDEO.length, status: 206, range: `bytes 3145718-3145727/${VIDEO.length}`, same: true, next: 10, hash: createHash("sha256").update(VIDEO).digest("hex") });
  if (process.env.LESSON_VIDEO) {
    await ama.evaluate(async () => { const v = document.querySelector(".lesson-files video"); v.muted = true; await v.play(); v.currentTime = v.duration * 0.9; await new Promise((r) => v.addEventListener("seeked", r, { once: true })); });
    await ama.evaluate(() => document.querySelector(".lesson-files video").pause());
  }
  await ama.click(".lesson-voice .att-play");
  await ama.locator('.lesson-voice .att-play[aria-label="Pause"], .lesson-voice .att-time:has-text("0:0")').first().waitFor();
  if (process.env.SHOT_DIR) await ama.screenshot({ path: `${process.env.SHOT_DIR}/files-student.png`, fullPage: true });
  assert.deepEqual(ama.problems, []);

  const sia = await person(ctx);
  await signUp(sia, STRANGER);
  assert.equal(await statusOf(sia, files.document), 404, "not for someone outside the class");
  assert.equal(await sia.evaluate(() => fetch("/api/lesson-file", { method: "POST", body: JSON.stringify({ kind: "photo", name: "a", size: 500 }) }).then((r) => r.status)), 403, "students cannot add lesson files");
  const dora = await as(ctx, PEOPLE.dean);
  assert.equal(await statusOf(dora, files.document), 200, "academic leadership reviews lessons");
  for (const p of [ama, sia, dora]) await p.context().close();
});

test("files can be added to a draft by chatting, and taken off on the lesson page", async () => {
  await testDb("UPDATE lesson SET status = 'DRAFT' WHERE id = $1", [lessonId]);
  const leo = await lecturer();
  await leo.goto(`${URL_BASE}/dashboard`);
  await leo.click(".sa-launch");
  await leo.click(".sa-add");
  await leo.setInputFiles('.sa-files input[aria-label="Choose a document"]', { name: "Exercise.pdf", mimeType: "application/pdf", buffer: PDF });
  await leo.waitForFunction(() => document.querySelector(".added-files") && !document.querySelector(".added-files").textContent.includes("Sending"));
  await leo.fill("#sa-input", "Add this to my lesson about keeping records");
  await leo.click(".sa-form button[type=submit]");
  await leo.click('.sa-task button:has-text("Add the files")');
  await leo.locator('.sa-task.done:has-text("1 file was added")').waitFor();

  await leo.goto(`${URL_BASE}/teach/${classId}/content/${lessonId}`);
  assert.equal(await leo.locator(".added-files li").count(), 5);
  await leo.click('button[aria-label="Remove How to file.webm"]');
  if (process.env.SHOT_DIR) await leo.locator(".lesson-file-field").screenshot({ path: `${process.env.SHOT_DIR}/files-edit.png` });
  await submit(leo, 'button:has-text("Save draft")');
  await leo.waitForURL(/\/content\?ok=/);
  const files = await testDb('SELECT name FROM lesson_file WHERE "lessonId" = $1 ORDER BY sort', [lessonId]);
  assert.equal(files.length, 4);
  assert.equal(files.at(-1).name, "Exercise.pdf");
  assert.equal((await testDb("SELECT count(*)::int AS n FROM lesson_file_part p LEFT JOIN lesson_file f ON f.id = p.\"fileId\" WHERE f.kind = 'video' OR f.id IS NULL"))[0].n, 0, "a removed video's parts go with it");
  await leo.context().close();
});
