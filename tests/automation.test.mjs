import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read, useBrowser, openPage } from './helpers.mjs';
import { datesIn, daysUntil } from '../scripts/automation/checks.mjs';

const ctx = useBrowser();

test('the report finds dates however they are written, and counts the days', () => {
  assert.deepEqual(datesIn('Register by January 4, 2027 <time datetime="2027-03-08">March 8</time>'), ['2027-01-04', '2027-03-08']);
  assert.equal(daysUntil('2027-01-04', Date.parse('2026-12-23T12:00:00Z')), 12);
  assert.ok(daysUntil('2027-01-04', Date.parse('2027-01-06T00:00:00Z')) < 0);
});

test('the home banner drops dates once they have passed', async () => {
  const banner = async (now) => {
    const page = await openPage(ctx, 'index.html');
    await page.clock.setFixedTime(new Date(now));
    await page.reload();
    const text = await page.locator('.graduation-announcement').allInnerTexts();
    await page.close();
    return text.join(' ');
  };
  assert.match(await banner('2027-01-04T20:00:00Z'), /Register by January 4/);
  const later = await banner('2027-01-05T08:00:00Z');
  assert.ok(!later.includes('Register by') && /Classes begin March 8/.test(later), later);
  assert.equal(await banner('2027-03-09T08:00:00Z'), '');
});

test('internal files are not served by the website', () => {
  const [folders, notes] = JSON.parse(read('vercel.json')).redirects.map((r) => new RegExp(`^${r.source}$`));
  for (const path of ['/platform/package.json', '/scripts/layout.mjs', '/tests/helpers.mjs', '/android/README.md']) assert.match(path, folders);
  assert.match('/FEATURES.md', notes);
  for (const path of ['/', '/app', '/data/assistant.json', '/assets/js/main.js']) assert.ok(!folders.test(path) && !notes.test(path), path);
});
