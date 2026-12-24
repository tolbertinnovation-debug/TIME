import { classAccess } from "@/lib/class-access";
import { prisma } from "@/lib/db";
import { feeStatusOf } from "@/lib/fees-data";
import type { LessonFileRef } from "@/lib/lesson-media";
import { can, classCan, type Role } from "@/lib/permissions";
import type { CurrentUser } from "@/lib/session";

export const mayAddLessonFiles = (role: Role) => role === "LECTURER" || role === "ADMIN";

// Room for all lesson files together, so they can never fill the database that the whole platform needs.
// LESSON_FILES_MB in Vercel's settings changes it, for example after moving to a larger database plan.
export const libraryRoom = () => (Number(process.env.LESSON_FILES_MB) || 400) * 1024 * 1024;

export const FILE_FIELDS = { id: true, kind: true, name: true, size: true, seconds: true, wave: true } as const;
export const withFiles = { files: { where: { ready: true }, orderBy: { sort: "asc" as const }, select: FILE_FIELDS } };
export const asRefs = (files: { id: string; kind: string; name: string; size: number; seconds: number | null; wave: string | null }[]) => files as LessonFileRef[];

// A lesson's file is for the people who may read that lesson: its course's lecturers, academic
// leadership, and, once it is published, students whose class is open to them.
export async function maySeeLessonFile(user: CurrentUser, file: { uploaderId: string | null; lesson: { status: string; module: { courseId: string } } | null }): Promise<boolean> {
  if (!file.lesson) return file.uploaderId === user.id;
  if (user.role === "ADMIN" || can(user.role, "content.review")) return true;
  const courseId = file.lesson.module.courseId;
  if (user.role === "LECTURER") {
    const taught = await prisma.classStaff.findFirst({ where: { userId: user.id, role: "LECTURER", class: { courseId } }, select: { classId: true } });
    const access = taught && (await classAccess(user, taught.classId));
    if (access && classCan(access, "content.edit")) return true;
  }
  if (file.lesson.status !== "PUBLISHED") return false;
  const enrolments = await prisma.enrolment.findMany({ where: { userId: user.id, status: { in: ["ACTIVE", "COMPLETED"] }, class: { courseId } }, select: { id: true } });
  for (const e of enrolments) if ((await feeStatusOf(e.id)).hasAccess) return true;
  return false;
}

// Puts files the person has just added into a lesson, after those already there.
export async function attachFiles(lessonId: string, userId: string, ids: string[]): Promise<number> {
  const from = await prisma.lessonFile.count({ where: { lessonId } });
  let added = 0;
  for (const id of ids) added += (await prisma.lessonFile.updateMany({ where: { id, uploaderId: userId, lessonId: null, ready: true }, data: { lessonId, sort: from + added } })).count;
  return added;
}
