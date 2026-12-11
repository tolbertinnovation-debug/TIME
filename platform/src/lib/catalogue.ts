// The public course catalogue: courses with their next start date, whether applications are open,
// and the lecturers assigned to upcoming classes.
import { prisma } from "@/lib/db";
import { applyWhen, openDueIntakes, takingApplications, today } from "@/lib/intakes";

export const WEBSITE = "https://tolbertinnovation-debug.github.io/TIME/";

export type Schedule = {
  start: Date;
  registerBy: Date | null;
  open: boolean; // a class of this course is taking applications now
  when: string; // what to tell a visitor when it is not, e.g. "Applications open on Monday, April 14, 2027."
  tracks: ("WEEKDAY" | "SATURDAY")[];
  lecturers: string[];
};

// Each course's next intake: from its own classes where there are any, otherwise TIME's next intake.
// An intake whose registration date has passed is skipped: students look at the one after it.
export async function schedules(courseIds: string[]): Promise<Map<string, Schedule>> {
  await openDueIntakes();
  const from = today();
  const upcoming = { startDate: { gte: from }, status: { not: "CLOSED" as const }, OR: [{ registerBy: null }, { registerBy: { gte: from } }] };
  const [intakes, classes] = await Promise.all([
    prisma.intake.findMany({ where: upcoming, orderBy: { startDate: "asc" } }),
    prisma.courseClass.findMany({
      where: { courseId: { in: courseIds }, status: { not: "ENDED" }, intake: upcoming },
      orderBy: { intake: { startDate: "asc" } },
      include: { intake: true, staff: { where: { role: "LECTURER" }, include: { user: { select: { name: true } } } } },
    }),
  ]);
  const out = new Map<string, Schedule>();
  for (const id of courseIds) {
    const own = classes.filter((c) => c.courseId === id);
    const openOwn = own.filter((c) => c.status === "OPEN" && takingApplications(c.intake, from));
    // The intake to show: the first one this course can be applied to, else the next one coming.
    const first = openOwn[0]?.intake ?? intakes.find((i) => i.status === "PLANNED") ?? own[0]?.intake ?? intakes[0];
    if (!first) continue;
    const same = own.filter((c) => c.intakeId === first.id);
    const open = openOwn.length > 0;
    out.set(id, {
      start: first.startDate,
      registerBy: first.registerBy,
      open,
      when: open ? "Applications are open." : first.status === "OPEN" ? "No class of this course is taking applications this intake." : applyWhen(first, from),
      tracks: [...new Set(same.map((c) => c.track))],
      lecturers: [...new Set(same.flatMap((c) => c.staff.map((s) => s.user.name)))],
    });
  }
  return out;
}
