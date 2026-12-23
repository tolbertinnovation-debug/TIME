// Is everything people rely on working? Prints what is wrong and exits 1.
import { get, PLATFORM, SITE } from './checks.mjs';

const checks = [
  ['Website home page', `${SITE}/`, async (r) => (await r.text()).includes('TIME Inc.')],
  ['Fees & admissions page', `${SITE}/admissions`],
  ['Android app download', `${SITE}/assets/downloads/TIME-Learning.apk`, (r) => r.headers.get('content-type')?.includes('android'), { method: 'HEAD' }],
  ['TIME Learning and its database', `${PLATFORM}/api/health`, async (r) => (await r.text()).includes('"ok":true')],
  ['TIME Learning sign-in page', `${PLATFORM}/sign-in`],
];

const problems = [];
for (const [name, url, good, options] of checks) {
  const res = await get(url, options);
  if (!res.ok || (good && !(await good(res)))) problems.push(`- **${name}** (${url}): ${res.status ? `answered ${res.status}` : `no answer (${res.error})`}`);
}
console.log(problems.length ? problems.join('\n') : 'Everything answered.');
process.exit(problems.length ? 1 : 0);
