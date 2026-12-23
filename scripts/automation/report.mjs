// The weekly improvement report: what has gone out of date, broken or slow. Prints Markdown.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { datesIn, daysUntil, get, PLATFORM, SITE } from './checks.mjs';

const root = new URL('../../', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');
const sections = [];
const section = (title, items) => sections.push(`## ${title}\n${items.length ? items.map((i) => `- [ ] ${i}`).join('\n') : 'Nothing to do.'}`);

// 1. Dates on the website that have passed or are close.
const files = [...readdirSync(root).filter((f) => f.endsWith('.html')), 'data/programs.json', 'data/assistant.json'];
const where = new Map();
for (const file of files) for (const date of datesIn(read(file))) where.set(date, [...(where.get(date) ?? []), file]);
section('Dates to check', [...where].sort().flatMap(([date, list]) => {
  const days = daysUntil(date, Date.now());
  if (days > 30) return [];
  const when = days < 0 ? `passed ${-days} days ago` : `in ${days} days`;
  return days < -120 ? [] : [`**${date}** (${when}) is written in ${list.slice(0, 6).join(', ')}${list.length > 6 ? ` and ${list.length - 6} more` : ''}`];
}));

// 2. Broken links and files on the live website.
const pages = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const links = new Map();
const slow = [];
for (const page of pages) {
  const started = Date.now();
  const res = await get(page);
  const html = await res.text();
  if (!res.ok) links.set(page, 'sitemap.xml');
  if (Date.now() - started > 3000) slow.push(`${page} took ${((Date.now() - started) / 1000).toFixed(1)} s`);
  for (const [, raw] of html.matchAll(/(?:href|src)="([^"#]+)/g)) {
    if (/^(mailto|tel|data|javascript):/.test(raw)) continue;
    const url = new URL(raw.replace(/&amp;/g, '&'), page).href;
    if (/^https?:/.test(url) && !links.has(url)) links.set(url, page);
  }
}
const broken = [];
for (const [url, from] of links) {
  const res = await get(url, { method: 'HEAD' }, 2, 5000);
  // Some sites refuse automated visitors; only a clear "gone" counts for other people's sites.
  const gone = url.startsWith(SITE) ? !res.ok && res.status !== 405 : [404, 410].includes(res.status);
  if (gone) broken.push(`${url} (${res.status || res.error}), linked from ${from}`);
}
section('Broken links', broken);

// 3. Speed and weight.
const heavy = readdirSync(new URL('assets/img/', root)).filter((f) => /\.(jpe?g|png)$/i.test(f))
  .map((f) => [f, statSync(new URL(`assets/img/${f}`, root)).size]).filter(([, size]) => size > 400_000)
  .map(([f, size]) => `assets/img/${f} is ${Math.round(size / 1024)} KB: make it smaller`);
section('Speed', [...slow, ...heavy]);

// 4. Safety of the two live sites.
const safety = [];
for (const [name, url] of [['Website', `${SITE}/`], ['TIME Learning', `${PLATFORM}/sign-in`]]) {
  const { headers } = await get(url);
  for (const h of ['strict-transport-security', 'x-content-type-options', 'x-frame-options', 'referrer-policy']) {
    if (!headers.get(h)) safety.push(`${name} does not send \`${h}\``);
  }
}
for (const path of ['/FEATURES.md', '/platform/package.json']) {
  const res = await get(`${SITE}${path}`, { redirect: 'manual' });
  if (res.status === 200) safety.push(`Internal file is public: ${SITE}${path}`);
}
for (const dir of ['.', 'platform', 'backend']) {
  let out;
  try {
    out = execFileSync('npm', ['audit', '--json', '--package-lock-only', '--omit=dev'], { cwd: new URL(`${dir}/`, root), encoding: 'utf8' });
  } catch (error) {
    out = error.stdout; // npm exits 1 when it finds something.
  }
  const { metadata } = JSON.parse(out || '{}');
  if (!metadata) safety.push(`Could not check the packages in \`${dir}\``);
  else if (metadata.vulnerabilities.high + metadata.vulnerabilities.critical > 0) safety.push(`\`${dir}\` has ${metadata.vulnerabilities.high} high and ${metadata.vulnerabilities.critical} critical package warnings in what runs live: run \`npm audit\``);
}
section('Safety', safety);

console.log(`Checked ${new Date().toISOString().slice(0, 10)}: ${pages.length} pages and ${links.size} links.\n\n${sections.join('\n\n')}`);
