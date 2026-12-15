import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { DESKTOP, PHONE, openPage, useBrowser } from './helpers.mjs';
import { catalogue, SCHOOLS } from '../scripts/catalogue.mjs';
import { DATA as PROGRAMS } from '../scripts/programs.mjs';

const ctx = useBrowser();

test('the catalogue and programs page are up to date', () => {
  execFileSync('node', ['scripts/catalogue.mjs', '--check'], { cwd: new URL('..', import.meta.url), stdio: 'pipe' });
});

test('every program course belongs to exactly one school, and only Special Education has a confirmed mode', () => {
  const cat = catalogue();
  const total = PROGRAMS.reduce((n, p) => n + p.courses.length, 0);
  assert.equal(cat.courses.length, total);
  const ids = new Set(SCHOOLS.map((s) => s.id));
  for (const c of cat.courses) {
    assert.ok(ids.has(c.school_id), `${c.id} has a school`);
    assert.ok(['on-campus', 'blended', 'online'].includes(c.delivery_mode));
    assert.equal(c.delivery_confirmed, c.program_id === 'special-education', c.id);
  }
  assert.equal(new Set(cat.courses.map((c) => c.id)).size, cat.courses.length, 'course ids are unique');
  for (const s of SCHOOLS) assert.ok(cat.courses.some((c) => c.school_id === s.id), `${s.id} has courses`);
});

test('the programs page lists every course by school and by program, each linking to its course page', async () => {
  const cat = catalogue();
  const page = await openPage(ctx, 'programs.html', DESKTOP);
  assert.equal(await page.locator('#schools .school-card').count(), 4);
  assert.equal(await page.locator('#schools .school-courses > ul > li').count(), cat.courses.length);
  await page.locator('#school-business-media summary').click();
  const quickbooks = page.locator('#school-business-media li', { hasText: 'QuickBooks' });
  assert.ok(await quickbooks.locator('.mode-online').isVisible());
  assert.equal(await quickbooks.locator('a').getAttribute('href'), 'course.html#diploma--quickbooks');
  assert.equal(await page.locator('#course-tabs [role="tab"]').count(), PROGRAMS.length, 'one tab per program, Special Education included');
  assert.equal(await page.locator('#course-tabs .course-list li a[href^="course.html#"]').count(), cat.courses.length);
  assert.equal(await page.locator('.ph-facts li').nth(1).locator('strong').textContent(), String(cat.courses.length), 'the real number of courses');
  assert.deepEqual(page.problems, []);
  await page.close();
});

test('course.html shows one course from its address, with fee, dates and ways to register', async () => {
  const page = await openPage(ctx, 'course.html#diploma--quickbooks', PHONE);
  assert.equal(await page.locator('h1').textContent(), 'QuickBooks');
  assert.equal(await page.locator('.course-detail:visible').count(), 1);
  const course = page.locator('#diploma--quickbooks');
  assert.match(await course.textContent(), /US\$175 \(LRD 29,750\)/);
  assert.match(await course.textContent(), /Classes begin March 8, 2027; register by January 4, 2027/);
  assert.match(await course.locator('a[href^="https://wa.me/"]').getAttribute('href'), /QuickBooks/);
  assert.equal(await course.locator('a', { hasText: 'Apply online' }).getAttribute('href'), 'https://time-learning.vercel.app/catalogue/diploma--quickbooks');
  assert.match(await page.title(), /^QuickBooks \| TIME Inc\./);
  await page.click('.course-back a[href="course.html"]');
  await page.waitForFunction(() => !document.getElementById('course-page').classList.contains('single'));
  assert.equal(await page.locator('.course-detail').count(), catalogue().courses.length);
  assert.ok(await page.locator('#special-education--school-leadership-and-management').textContent().then((t) => t.includes('Rev. Yekeku')), 'lecturers are shown where known');
  assert.deepEqual(page.problems, []);
  await page.close();
});

test('"Ask TIME about this course" opens the chat with the course question', async () => {
  const page = await openPage(ctx, 'course.html#diploma--quickbooks', PHONE);
  await page.route('https://time-learning.vercel.app/api/assistant', (route) => route.abort());
  await page.locator('#diploma--quickbooks [data-ask]').click();
  await page.locator('#time-assistant').waitFor({ state: 'visible' });
  await page.locator('.chat-msg.user', { hasText: 'QuickBooks' }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.chat-msg.bot').length >= 2 && !document.querySelector('.chat-thinking'));
  const reply = await page.locator('.chat-msg.bot').last().textContent();
  assert.match(reply, /QuickBooks[\s\S]*US\$175 \(LRD 29,750\)[\s\S]*March 8, 2027/, 'the course fee and start date');
  await page.close();
});

test('course.html shows the courses 8 at a time, with Previous, Next and page numbers', async () => {
  const total = catalogue().courses.length;
  const pages = Math.ceil(total / 8);
  const page = await openPage(ctx, 'course.html', DESKTOP);
  const status = page.locator('.course-pages-status');
  const nav = page.locator('nav.course-pages');
  assert.equal(await page.locator('.course-detail:visible').count(), 8);
  assert.equal(await status.textContent(), `Showing 1–8 of ${total} courses. Page 1 of ${pages}.`);
  assert.equal(await nav.locator('[aria-current="page"]').textContent(), '1');
  assert.equal(await nav.locator('[aria-disabled="true"]').textContent(), '← Previous');

  await nav.locator('a', { hasText: 'Next →' }).click();
  await page.waitForFunction(() => location.search === '?page=2');
  assert.equal(await status.textContent(), `Showing 9–16 of ${total} courses. Page 2 of ${pages}.`);
  assert.equal(await page.locator('.course-detail:visible').count(), 8);
  assert.equal(await page.locator('.course-school:visible .course-detail:visible').count(), 8, 'only schools with courses on this page show');

  await nav.getByRole('link', { name: `Page ${pages}` }).click();
  assert.equal(await page.locator('.course-detail:visible').count(), total - (pages - 1) * 8);
  assert.equal(await nav.locator('[aria-disabled="true"]').textContent(), 'Next →');
  await nav.locator('a', { hasText: '← Previous' }).click();
  assert.equal(await nav.locator('[aria-current="page"]').textContent(), String(pages - 1));
  await page.goBack();
  assert.equal(await nav.locator('[aria-current="page"]').textContent(), String(pages));

  await page.goto(page.url().replace(/course\.html.*/, 'course.html?page=99'));
  assert.equal(await page.locator('.course-pages [aria-current="page"]').textContent(), String(pages), 'a page past the end shows the last page');
  await page.goto(page.url().replace(/course\.html.*/, 'course.html?page=3#diploma--quickbooks'));
  assert.equal(await page.locator('.course-detail:visible').count(), 1, 'a course address shows that course whatever the page');
  assert.equal(await page.locator('nav.course-pages').isVisible(), false);
  assert.deepEqual(page.problems, []);
  await page.close();

  const phone = await openPage(ctx, 'course.html?page=2', PHONE);
  assert.equal(await phone.locator('.course-detail:visible').count(), 8);
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll on a phone');
  assert.deepEqual(phone.problems, []);
  await phone.close();
});
