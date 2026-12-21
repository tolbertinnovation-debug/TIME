import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ALL_PAGES, read } from './helpers.mjs';
import { ROOT } from './serve.mjs';

const APK = 'assets/downloads/TIME-Learning.apk';

test('the Android app download is a real app file of a sensible size', () => {
  const bytes = readFileSync(join(ROOT, APK));
  assert.equal(bytes.subarray(0, 2).toString('latin1'), 'PK', 'an APK is a zip file');
  assert.ok(bytes.includes(Buffer.from('AndroidManifest.xml')), 'it contains an Android manifest');
  const mb = statSync(join(ROOT, APK)).size / 1e6;
  assert.ok(mb > 0.5 && mb < 20, `size ${mb.toFixed(1)} MB`);
});

test('the app page offers the download and the install steps, and every page links to it', () => {
  const html = read('app.html');
  assert.ok(html.includes(`href="${APK}" download="TIME-Learning.apk"`));
  assert.match(html, /id="install"[\s\S]*Download the app[\s\S]*Install and sign in/);
  assert.match(html, /Version \d+\.\d+\.\d+ · [\d.]+ MB/);
  const size = (statSync(join(ROOT, APK)).size / 1048576).toFixed(1);
  assert.ok(html.includes(`· ${size} MB ·`), `the page states the real size (${size} MB)`);
  for (const page of ALL_PAGES)
    assert.ok(read(page).includes('href="app">Android app</a>'), `${page} links to the app page`);
});
