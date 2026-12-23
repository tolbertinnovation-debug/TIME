// Shared by the site monitor and the weekly improvement report. No dependencies.
export const SITE = 'https://www.timeliberia.org';
export const PLATFORM = 'https://learn.timeliberia.org';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Every date written as "January 4, 2027" or in a datetime="2027-01-04" attribute.
export function datesIn(text) {
  const found = new Set();
  for (const [, month, day, year] of text.matchAll(new RegExp(`\\b(${MONTHS.join('|')}) (\\d{1,2}), (20\\d\\d)\\b`, 'g'))) {
    found.add(`${year}-${String(MONTHS.indexOf(month) + 1).padStart(2, '0')}-${day.padStart(2, '0')}`);
  }
  for (const [, iso] of text.matchAll(/datetime="(20\d\d-\d\d-\d\d)"/g)) found.add(iso);
  return [...found].sort();
}

export const daysUntil = (iso, now) => Math.ceil((Date.parse(`${iso}T23:59:59Z`) - now) / 86_400_000) - 1;

export async function get(url, options = {}, tries = 3, wait = 15_000) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'site-check' }, ...options });
      if (res.status < 500 || i >= tries) return res;
    } catch (error) {
      if (i >= tries) return { status: 0, ok: false, headers: new Headers(), text: async () => '', error: String(error.cause?.code ?? error.name) };
    }
    await new Promise((r) => setTimeout(r, wait));
  }
}
