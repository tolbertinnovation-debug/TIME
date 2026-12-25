"use server";

// Looking over lessons after they are published. Lecturers publish straight to students; academic
// leadership and administrators read new lessons here and remove one that is wrong.
import { revalidatePath } from "next/cache";
import { back } from "@/lib/action-helpers";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { notify } from "@/lib/notify";
import { can } from "@/lib/permissions";
import { requireUser } from "@/lib/session";

async function lessonToReview(form: FormData) {
  const user = await requireUser();
  if (!can(user.role, "content.review")) back("/dashboard", "error", "Your role does not allow that.");
  const lesson = await prisma.lesson.findUnique({ where: { id: String(form.get("lessonId") ?? "") }, include: { module: { include: { course: true } } } });
  if (!lesson) back("/admin/content", "error", "That lesson no longer exists.");
  return { user, lesson, course: lesson.module.course, returnTo: `/admin/content/${lesson.module.courseId}` };
}

export async function checkLessonAction(form: FormData) {
  const { user, lesson, course, returnTo } = await lessonToReview(form);
  await prisma.lesson.update({ where: { id: lesson.id }, data: { checkedAt: new Date() } });
  await audit({ actor: user, action: "content.lesson_checked", summary: `${user.name} checked the lesson "${lesson.title}" in ${course.title}`, entityType: "lesson", entityId: lesson.id });
  revalidatePath("/admin");
  back(returnTo, "ok", `${lesson.title} is marked as checked.`);
}

// Hides a lesson for its lecturer to correct, or deletes it. Either way the lecturers are told why.
export async function removeLessonAction(form: FormData) {
  const { user, lesson, course, returnTo } = await lessonToReview(form);
  const remove = form.get("how") === "delete";
  const reason = String(form.get("reason") ?? "").trim().slice(0, 400);
  if (reason.length < 5) back(returnTo, "error", "Say briefly why, so the lecturer knows what to correct.");
  if (remove) await prisma.lesson.delete({ where: { id: lesson.id } });
  else await prisma.lesson.update({ where: { id: lesson.id }, data: { status: "DRAFT" } });
  await audit({
    actor: user, action: remove ? "content.lesson_deleted" : "content.lesson_unpublished",
    summary: `${user.name} ${remove ? "deleted" : "took back to draft"} the lesson "${lesson.title}" in ${course.title}. Reason: ${reason}`, entityType: "lesson", entityId: lesson.id,
  });
  const classes = await prisma.courseClass.findMany({ where: { courseId: course.id, status: { not: "ENDED" } }, orderBy: { createdAt: "desc" }, select: { id: true, staff: { where: { role: "LECTURER" }, select: { userId: true } } } });
  const told = new Set([user.id]);
  for (const c of classes) {
    const lecturers = c.staff.map((s) => s.userId).filter((id) => !told.has(id));
    lecturers.forEach((id) => told.add(id));
    await notify(lecturers, { title: `${remove ? "Lesson deleted" : "Please correct a lesson"}: ${lesson.title}`, body: `${course.title}. Reason: ${reason}`, href: `/teach/${c.id}/content` });
  }
  revalidatePath("/admin");
  back(returnTo, "ok", remove ? `${lesson.title} was deleted.` : `${lesson.title} is hidden from students until its lecturer corrects and publishes it.`);
}
