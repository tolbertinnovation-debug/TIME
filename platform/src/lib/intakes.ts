// How intakes open for applications, and telling students who are waiting for a course.
//
// An intake with an "applications open" date (opensOn) opens by itself on that day: every active
// course gets a weekday and a Saturday class, and students can apply until the "register by" date.
// The registrar closes the classes that will not run. An intake without that date opens only when
// the registrar opens it, which creates the same classes.
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { notify } from "@/lib/notify";
import type { CurrentUser } from "@/lib/session";

import { takingApplications, today, TRACKS } from "@/lib/intake-rules";

export { applyWhen, defaultOpensOn, dueToOpen, takingApplications, today } from "@/lib/intake-rules";

// Opens an intake: creates a weekday and a Saturday class of every active course (skipping any that
// exist), marks the intake open and tells the students waiting for those courses.
export async function openIntake(intakeId: string, actor: CurrentUser | null): Promise<number> {
  const [intake, courses, centre] = await Promise.all([
    prisma.intake.findUnique({ where: { id: intakeId } }),
    prisma.course.findMany({ where: { active: true }, select: { id: true, deliveryMode: true } }),
    prisma.studyCentre.findFirst({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);
  if (!intake) return 0;
  const { count } = await prisma.courseClass.createMany({
    skipDuplicates: true,
    data: courses.flatMap((c) => TRACKS.map((track) => ({
      courseId: c.id, intakeId, track, mode: c.deliveryMode,
      // Blended and on-campus classes meet at TIME's study centre; the registrar can change it.
      studyCentreId: c.deliveryMode === "ONLINE" ? null : centre?.id ?? null,
    }))),
  });
  // Only the request that moves the intake from planned (or closed) to open does the rest.
  const moved = await prisma.intake.updateMany({ where: { id: intakeId, status: { not: "OPEN" } }, data: { status: "OPEN" } });
  if (moved.count === 0) return count;
  const by = actor ? actor.name : "The platform";
  await audit({ actor, action: "setup.intake_status", summary: `${by} opened for applications the ${intake.name} intake (${count} new class${count === 1 ? "" : "es"})`, entityType: "intake", entityId: intake.id, meta: { from: intake.status, to: "OPEN", classesCreated: count } });
  await tellWaiting(courses.map((c) => c.id));
  return count;
}

// Opens every intake whose opening day has come. Cheap when there is nothing to do, so the pages
// students use to apply call it on each visit.
export async function openDueIntakes(): Promise<void> {
  const on = today();
  const due = await prisma.intake.findMany({ where: { status: "PLANNED", opensOn: { lte: on }, startDate: { gt: on } }, select: { id: true } });
  for (const i of due) await openIntake(i.id, null);
}

// Tells the students waiting for these courses that a class of theirs is taking applications,
// then forgets their wait. Only courses with an open class are told.
export async function tellWaiting(courseIds: string[]): Promise<void> {
  if (!courseIds.length) return;
  const on = today();
  const classes = await prisma.courseClass.findMany({
    where: { courseId: { in: courseIds }, status: "OPEN", intake: { status: "OPEN" } },
    include: { course: true, intake: true },
    orderBy: { intake: { startDate: "asc" } },
  });
  const open = new Map<string, (typeof classes)[number]>();
  for (const c of classes) if (!open.has(c.courseId) && takingApplications(c.intake, on)) open.set(c.courseId, c);
  if (!open.size) return;
  const waiting = await prisma.courseInterest.findMany({ where: { courseId: { in: [...open.keys()] } } });
  for (const [courseId, cls] of open) {
    const ids = waiting.filter((w) => w.courseId === courseId).map((w) => w.userId);
    if (!ids.length) continue;
    const until = cls.intake.registerBy ? ` Apply by ${cls.intake.registerBy.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}.` : "";
    await notify(ids, { title: `${cls.course.title} is open for applications`, body: `You asked to be told when ${cls.course.title} opens. You can now apply for the ${cls.intake.name} intake.${until}`, href: `/apply?course=${encodeURIComponent(courseId)}` });
    await prisma.courseInterest.deleteMany({ where: { courseId, userId: { in: ids } } });
  }
}

