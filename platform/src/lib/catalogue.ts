// The public course catalogue: courses with their next start date, whether applications are open,
// and the lecturers assigned to upcoming classes.
import { prisma } from "@/lib/db";

export const WEBSITE = "https://tolbertinnovation-debug.github.io/TIME/";

export type Schedule = {
  start: Date;
  registerBy: Date | null;
  open: boolean; // a class of this course is taking applications now
  tracks: ("WEEKDAY" | "SATURDAY")[];
  lecturers: string[];
};

const today = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
};

// Each course's next intake: from its own classes where there are any, otherwise TIME's next intake.
export async function schedules(courseIds: string[]): Promise<Map<string, Schedule>> {
  const from = today();
  const [intakes, classes] = await Promise.all([
    prisma.intake.findMany({ where: { startDate: { gte: from }, status: { not: "CLOSED" } }, orderBy: { startDate: "asc" } }),
    prisma.courseClass.findMany({
      where: { courseId: { in: courseIds }, status: { not: "ENDED" }, intake: { startDate: { gte: from }, status: { not: "CLOSED" } } },
      orderBy: { intake: { startDate: "asc" } },
      include: { intake: true, staff: { where: { role: "LECTURER" }, include: { user: { select: { name: true } } } } },
    }),
  ]);
  const out = new Map<string, Schedule>();
  for (const id of courseIds) {
    const own = classes.filter((c) => c.courseId === id);
    const first = own[0]?.intake ?? intakes[0];
    if (!first) continue;
    const same = own.filter((c) => c.intakeId === first.id);
    out.set(id, {
      start: first.startDate,
      registerBy: first.registerBy,
      open: own.some((c) => c.status === "OPEN" && c.intake.status === "OPEN"),
      tracks: [...new Set(same.map((c) => c.track))],
      lecturers: [...new Set(same.flatMap((c) => c.staff.map((s) => s.user.name)))],
    });
  }
  return out;
}
