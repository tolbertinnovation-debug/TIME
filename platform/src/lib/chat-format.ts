// How chat times are written, in Liberia time. Used by the server and on the phone alike.
const zone = "Africa/Monrovia";
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: zone });
const SHORT_DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: zone });
const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: zone });

export const clock = (d: Date) => TIME.format(d);
// The line between one day's messages and the next: "Today", "Yesterday" or the date.
export function dayLabel(d: Date, now = new Date()): string {
  if (DAY.format(d) === DAY.format(now)) return "Today";
  if (DAY.format(d) === DAY.format(new Date(now.getTime() - 86_400_000))) return "Yesterday";
  return DAY.format(d);
}
// Beside a chat in the list: the time for today, the date for an earlier day.
export const listTime = (d: Date) => (DAY.format(d) === DAY.format(new Date()) ? TIME.format(d) : SHORT_DAY.format(d));
