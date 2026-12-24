// Small text helpers for the class chat. Kept apart from the database code so they can be tested.

export type TextPart = { text: string; href?: string };

// Splits a message into plain text and web links, so links can be shown as links without ever
// treating the message as HTML.
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  const re = /\bhttps?:\/\/[^\s<>"]+/gi;
  let last = 0;
  for (const m of text.matchAll(re)) {
    // A full stop or bracket at the end of a sentence is not part of the link.
    const url = m[0].replace(/[.,!?;:)\]]+$/, "");
    const at = m.index ?? 0;
    if (at > last) parts.push({ text: text.slice(last, at) });
    parts.push({ text: url, href: url });
    last = at + url.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

const DAY = new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Africa/Monrovia" });
const LONG = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Monrovia" });
export const CHAT_TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Monrovia" });

// "Today", "Yesterday" or "Monday 7 December", by the Liberia calendar.
export function dayLabel(date: Date, now: Date): string {
  const key = DAY.format(date);
  if (key === DAY.format(now)) return "Today";
  if (key === DAY.format(new Date(now.getTime() - 86_400_000))) return "Yesterday";
  return LONG.format(date);
}
export const dayKey = (date: Date) => DAY.format(date);

// How long after sending a message its author can still correct it.
export const EDIT_MINUTES = 15;
export const canStillEdit = (sentAt: Date, now = new Date()) => now.getTime() - sentAt.getTime() < EDIT_MINUTES * 60_000;

export const CHAT_MAX = 1000;
// Messages a person may send in one minute, so the room cannot be flooded.
export const CHAT_PER_MINUTE = 12;
