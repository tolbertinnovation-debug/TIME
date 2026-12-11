// When an intake takes applications. Pure functions, so they can be unit tested and used by the seed.

export const TRACKS = ["WEEKDAY", "SATURDAY"] as const;

// Today as a calendar date (midnight UTC), the way intake dates are stored.
export function today(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

type IntakeDates = { status: "PLANNED" | "OPEN" | "CLOSED"; opensOn: Date | null; registerBy: Date | null; startDate: Date };

// Students can apply while the intake is open, until the end of its "register by" day
// (or, without one, until classes start).
export function takingApplications(i: IntakeDates, on = today()): boolean {
  if (i.status !== "OPEN") return false;
  const last = i.registerBy ?? i.startDate;
  return last.getTime() >= on.getTime();
}

// A planned intake whose opening day has come, and whose classes have not started.
export function dueToOpen(i: IntakeDates, on = today()): boolean {
  return i.status === "PLANNED" && i.opensOn != null && i.opensOn.getTime() <= on.getTime() && i.startDate.getTime() > on.getTime();
}

// What a visitor is told about applying for an intake that is not taking applications.
export function applyWhen(i: IntakeDates, on = today()): string {
  if (takingApplications(i, on)) return "Applications are open.";
  if (i.status === "OPEN" || i.status === "CLOSED") return "Applications for this intake have closed.";
  if (i.opensOn && i.opensOn.getTime() > on.getTime()) return `Applications open on ${i.opensOn.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}.`;
  return "Applications open soon.";
}

// The opening day the seed gives an intake that has none: six months before classes start.
export function defaultOpensOn(startDate: Date): Date {
  const d = new Date(startDate);
  d.setUTCMonth(d.getUTCMonth() - 6);
  return d;
}

