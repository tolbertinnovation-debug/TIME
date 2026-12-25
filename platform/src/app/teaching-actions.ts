"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { back, firstProblem } from "@/lib/action-helpers";
import { classLabel } from "@/lib/academics";
import { audit } from "@/lib/audit";
import { classAccess } from "@/lib/class-access";
import { attachFiles } from "@/lib/lesson-files";
import { fileIds, FILES_PER_LESSON } from "@/lib/lesson-media";
import { prisma } from "@/lib/db";
import { youtubeId } from "@/lib/video";
import { formatDateTime } from "@/lib/format";
import { classMemberIds, notify } from "@/lib/notify";
import { classCan, type ClassTask } from "@/lib/permissions";
import { requireUser } from "@/lib/session";

// Every action checks again that the person works with this class and may do this task.
async function requireStaff(classId: string, task: ClassTask) {
  const user = await requireUser();
  const access = await classAccess(user, classId);
  const cls = access ? await prisma.courseClass.findUnique({ where: { id: classId }, include: { course: true, intake: true } }) : null;
  if (!access || !cls || !classCan(access, task)) back("/dashboard", "error", "You do not work with that class, or your role does not allow that.");
  return { user, cls };
}

const value = (form: FormData, key: string) => { const v = form.get(key); return typeof v === "string" && v.trim() !== "" ? v : undefined; };
const text = (max: number, message: string) => z.string().trim().min(1, message).max(max, `Keep this under ${max} characters.`);
const link = z.string().trim().max(500, "That link is too long.").refine((v) => { try { return new URL(v).protocol === "https:"; } catch { return false; } }, "Enter a full link that starts with https://");

// ---- Lessons ----

// Tells the students attending each class of the course about lessons they can now open. A lesson is
// news only the first time it is published.
async function announceLessons(courseId: string, courseTitle: string, lessons: { id: string; title: string }[]): Promise<number> {
  if (!lessons.length) return 0;
  const told = new Set<string>();
  for (const { id } of await prisma.courseClass.findMany({ where: { courseId, status: { not: "ENDED" } }, select: { id: true } })) {
    const members = (await classMemberIds(id)).filter((m) => !told.has(m));
    members.forEach((m) => told.add(m));
    await notify(members, lessons.length === 1
      ? { title: `New lesson: ${lessons[0].title}`, body: `${courseTitle}. Open it to start learning.`, href: `/learn/${id}/${lessons[0].id}` }
      : { title: `${lessons.length} new lessons in ${courseTitle}`, body: lessons.map((l) => l.title).join(", "), href: `/learn/${id}` });
  }
  return told.size;
}
const toldText = (n: number) => (n ? ` ${n} ${n === 1 ? "student was" : "students were"} told.` : "");

export async function createModuleAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}/content`;
  const { user, cls } = await requireStaff(classId, "content.edit");
  const title = text(120, "Give the module a title.").safeParse(value(form, "title"));
  if (!title.success) back(returnTo, "error", firstProblem(title.error));
  const sort = await prisma.module.count({ where: { courseId: cls.courseId } });
  const mod = await prisma.module.create({ data: { courseId: cls.courseId, title: title.data, sort } });
  await audit({ actor: user, action: "content.module_created", summary: `${user.name} added the module "${mod.title}" to ${cls.course.title}`, entityType: "module", entityId: mod.id });
  back(returnTo, "ok", "Module added. Now add its lessons.");
}

const lessonSchema = z.object({
  moduleId: text(60, "Choose a module."),
  title: text(140, "Give the lesson a title."),
  kind: z.enum(["ONLINE", "PRACTICAL"], "Choose online or practical."),
  body: z.string().trim().min(20, "Write the lesson (at least 20 characters).").max(20000, "Keep the lesson under 20,000 characters. Split longer lessons in two."),
  minutes: z.coerce.number().int("Minutes must be a whole number.").min(1, "Minutes must be at least 1.").max(600, "That is too long for one lesson.").optional(),
  resourceUrl: link.optional(),
  videoUrl: z.string().trim().max(300, "That link is too long.").refine((v) => youtubeId(v) !== null, "Paste a YouTube link, like https://www.youtube.com/watch?v=… or https://youtu.be/…").optional(),
});

export async function saveLessonAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const lessonId = value(form, "lessonId");
  const returnTo = lessonId ? `/teach/${classId}/content/${lessonId}` : `/teach/${classId}/content/new`;
  const { user, cls } = await requireStaff(classId, "content.edit");
  const parsed = lessonSchema.safeParse({
    moduleId: value(form, "moduleId"), title: value(form, "title"), kind: value(form, "kind"), body: form.get("body"),
    minutes: value(form, "minutes"), resourceUrl: value(form, "resourceUrl"), videoUrl: value(form, "videoUrl"),
  });
  if (!parsed.success) back(returnTo, "error", firstProblem(parsed.error));
  const d = parsed.data;
  // The module must belong to this class's course.
  const mod = await prisma.module.findFirst({ where: { id: d.moduleId, courseId: cls.courseId } });
  if (!mod) back(returnTo, "error", "That module is not part of this course.");

  const files = fileIds(value(form, "files")).slice(0, FILES_PER_LESSON);
  const data = { moduleId: mod.id, title: d.title, kind: d.kind, body: d.body, minutes: d.minutes ?? null, resourceUrl: d.resourceUrl ?? null, videoUrl: d.videoUrl ?? null };
  const publish = form.get("publish") === "yes";
  const now = new Date();
  let id = lessonId ?? "", live = publish, news = publish;
  if (lessonId) {
    const before = await prisma.lesson.findFirst({ where: { id: lessonId, module: { courseId: cls.courseId } } });
    if (!before) back(`/teach/${classId}/content`, "error", "That lesson no longer exists.");
    // A published lesson stays published when it is changed.
    live = publish || before.status === "PUBLISHED";
    news = publish && !before.publishedAt;
    await prisma.lesson.update({ where: { id: lessonId }, data: { ...data, checkedAt: null, ...(live ? { status: "PUBLISHED", publishedAt: before.publishedAt ?? now } : {}) } });
    // The form lists every file the lesson should have: those taken off it are deleted.
    if (form.has("files")) {
      await prisma.lessonFile.deleteMany({ where: { lessonId, id: { notIn: files } } });
      await attachFiles(lessonId, user.id, files);
    }
    await audit({ actor: user, action: "content.lesson_updated", summary: `${user.name} edited the lesson "${d.title}" in ${cls.course.title}`, entityType: "lesson", entityId: lessonId });
    if (live && before.status !== "PUBLISHED") await audit({ actor: user, action: "content.published", summary: `${user.name} published the lesson "${d.title}" in ${cls.course.title}`, entityType: "lesson", entityId: lessonId });
  } else {
    const sort = await prisma.lesson.count({ where: { moduleId: mod.id } });
    const lesson = await prisma.lesson.create({ data: { ...data, sort, ...(publish ? { status: "PUBLISHED", publishedAt: now } : {}) } });
    id = lesson.id;
    await attachFiles(lesson.id, user.id, files);
    await audit({ actor: user, action: "content.lesson_created", summary: `${user.name} wrote the lesson "${d.title}" in ${cls.course.title}`, entityType: "lesson", entityId: lesson.id });
    if (publish) await audit({ actor: user, action: "content.published", summary: `${user.name} published the lesson "${d.title}" in ${cls.course.title}`, entityType: "lesson", entityId: lesson.id });
  }
  const told = news ? await announceLessons(cls.courseId, cls.course.title, [{ id, title: d.title }]) : 0;
  revalidatePath("/admin");
  back(`/teach/${classId}/content`, "ok", publish ? `Lesson published. Students can open it now.${toldText(told)}` : live ? "Changes saved. Students see them now." : "Lesson saved as a draft. Publish it when it is ready.");
}

// Adds photos, documents, videos or recordings to a lesson.
export async function addLessonFilesAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}/content`;
  const { user, cls } = await requireStaff(classId, "content.edit");
  const lesson = await prisma.lesson.findFirst({ where: { id: String(form.get("lessonId") ?? ""), module: { courseId: cls.courseId } }, include: { _count: { select: { files: true } } } });
  if (!lesson) back(returnTo, "error", "That lesson no longer exists.");
  const files = fileIds(value(form, "files"));
  if (!files.length) back(returnTo, "error", "Add at least one file first.");
  if (lesson._count.files + files.length > FILES_PER_LESSON) back(returnTo, "error", `A lesson can have up to ${FILES_PER_LESSON} files. This one already has ${lesson._count.files}.`);
  const added = await attachFiles(lesson.id, user.id, files);
  if (!added) back(returnTo, "error", "Those files are no longer here. Please add them again.");
  await prisma.lesson.update({ where: { id: lesson.id }, data: { checkedAt: null } });
  await audit({ actor: user, action: "content.lesson_updated", summary: `${user.name} added ${added} ${added === 1 ? "file" : "files"} to the lesson "${lesson.title}" in ${cls.course.title}`, entityType: "lesson", entityId: lesson.id });
  back(`${returnTo}/${lesson.id}`, "ok", `${added} ${added === 1 ? "file was" : "files were"} added to ${lesson.title}.`);
}

export async function deleteLessonAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}/content`;
  const { user, cls } = await requireStaff(classId, "content.edit");
  const lesson = await prisma.lesson.findFirst({ where: { id: String(form.get("lessonId") ?? ""), status: "DRAFT", module: { courseId: cls.courseId } } });
  if (!lesson) back(returnTo, "error", "Only a draft lesson can be deleted.");
  await prisma.lesson.delete({ where: { id: lesson.id } });
  await audit({ actor: user, action: "content.lesson_deleted", summary: `${user.name} deleted the draft lesson "${lesson.title}" from ${cls.course.title}`, entityType: "lesson", entityId: lesson.id });
  back(returnTo, "ok", "Draft deleted.");
}

export async function unpublishLessonAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}/content`;
  const { user, cls } = await requireStaff(classId, "content.edit");
  const lessonId = String(form.get("lessonId") ?? "");
  const lesson = await prisma.lesson.findFirst({ where: { id: lessonId, status: "PUBLISHED", module: { courseId: cls.courseId } } });
  if (!lesson) back(returnTo, "error", "That lesson is not published.");
  await prisma.lesson.update({ where: { id: lessonId }, data: { status: "DRAFT" } });
  await audit({ actor: user, action: "content.lesson_unpublished", summary: `${user.name} took the lesson "${lesson.title}" in ${cls.course.title} back to draft`, entityType: "lesson", entityId: lessonId });
  back(returnTo, "ok", "The lesson is a draft again. Students cannot see it until you publish it again.");
}

// Publishes every draft of the course at once. Nobody has to approve them first; academic leadership
// and administrators look at new lessons afterwards (see review-actions.ts).
export async function publishDraftsAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}/content`;
  const { user, cls } = await requireStaff(classId, "content.edit");
  const drafts = await prisma.lesson.findMany({ where: { status: { not: "PUBLISHED" }, module: { courseId: cls.courseId } }, orderBy: [{ module: { sort: "asc" } }, { sort: "asc" }], select: { id: true, title: true, publishedAt: true } });
  if (!drafts.length) back(returnTo, "error", "There are no draft lessons to publish.");
  const now = new Date();
  await prisma.$transaction([
    prisma.lesson.updateMany({ where: { id: { in: drafts.map((l) => l.id) }, publishedAt: null }, data: { publishedAt: now } }),
    prisma.lesson.updateMany({ where: { id: { in: drafts.map((l) => l.id) } }, data: { status: "PUBLISHED", checkedAt: null } }),
  ]);
  const what = `${drafts.length} ${drafts.length === 1 ? "lesson" : "lessons"}`;
  await audit({ actor: user, action: "content.published", summary: `${user.name} published ${what} in ${cls.course.title}`, entityType: "course", entityId: cls.courseId });
  const told = await announceLessons(cls.courseId, cls.course.title, drafts.filter((l) => !l.publishedAt));
  revalidatePath("/admin");
  back(returnTo, "ok", `${what} published. Students can open ${drafts.length === 1 ? "it" : "them"} now.${toldText(told)}`);
}

// ---- Sessions and attendance ----

const sessionSchema = z.object({
  title: text(120, "Give the session a title."),
  kind: z.enum(["ONLINE", "PRACTICAL"], "Choose online or practical."),
  // Times are entered and shown in Liberia time, which is the same as UTC.
  startsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose the date and time.").transform((v) => new Date(`${v}:00Z`)),
  meetingUrl: link.optional(),
});

export async function createSessionAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}/sessions`;
  const { user, cls } = await requireStaff(classId, "sessions.manage");
  const parsed = sessionSchema.safeParse({ title: value(form, "title"), kind: value(form, "kind"), startsAt: value(form, "startsAt"), meetingUrl: value(form, "meetingUrl") });
  if (!parsed.success) back(returnTo, "error", firstProblem(parsed.error));
  const d = parsed.data;
  if (d.kind === "ONLINE" && !d.meetingUrl) back(returnTo, "error", "An online session needs its meeting link.");
  const session = await prisma.classSession.create({ data: { classId, title: d.title, kind: d.kind, startsAt: d.startsAt, meetingUrl: d.meetingUrl ?? null, createdById: user.id } });
  await audit({ actor: user, action: "session.created", summary: `${user.name} scheduled "${d.title}" for ${classLabel(cls)}`, entityType: "session", entityId: session.id });
  await notify(await classMemberIds(classId), {
    title: `${d.kind === "ONLINE" ? "Live class" : "Practical session"}: ${d.title}`,
    body: `${cls.course.title}, ${formatDateTime(d.startsAt)} (Liberia time).${d.meetingUrl ? " The link to join is on your class page." : ""}`,
    href: `/learn/${classId}`,
  });
  back(returnTo, "ok", "Session added. Your students have been told.");
}

// After a live class, the lecturer adds the link to its recording for students who missed it.
export async function saveRecordingAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const sessionId = String(form.get("sessionId") ?? "");
  const returnTo = `/teach/${classId}/sessions`;
  const { user, cls } = await requireStaff(classId, "sessions.manage");
  const session = await prisma.classSession.findFirst({ where: { id: sessionId, classId } });
  if (!session) back(returnTo, "error", "That session no longer exists.");
  const raw = value(form, "recordingUrl");
  const parsed = link.optional().safeParse(raw);
  if (!parsed.success) back(returnTo, "error", firstProblem(parsed.error));
  const recordingUrl = parsed.data ?? null;
  if (recordingUrl === session.recordingUrl) back(returnTo, "ok", "Nothing changed.");
  await prisma.classSession.update({ where: { id: sessionId }, data: { recordingUrl } });
  await audit({ actor: user, action: "session.recording", summary: `${user.name} ${recordingUrl ? "added the recording of" : "removed the recording of"} "${session.title}" (${classLabel(cls)})`, entityType: "session", entityId: sessionId });
  if (recordingUrl) await notify(await classMemberIds(classId), { title: `Recording available: ${session.title}`, body: `${cls.course.title}. If you missed the class, watch it from your class page.`, href: `/learn/${classId}` });
  back(returnTo, "ok", recordingUrl ? "Recording added. Your students have been told." : "Recording removed.");
}

export async function saveAttendanceAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const sessionId = String(form.get("sessionId") ?? "");
  const returnTo = `/teach/${classId}/sessions/${sessionId}`;
  const { user, cls } = await requireStaff(classId, "sessions.manage");
  const session = await prisma.classSession.findFirst({ where: { id: sessionId, classId } });
  if (!session) back(`/teach/${classId}/sessions`, "error", "That session no longer exists.");

  // Only students enrolled in this class can be marked.
  const enrolments = await prisma.enrolment.findMany({ where: { classId, status: "ACTIVE" }, select: { id: true } });
  const marks = enrolments.flatMap((e) => {
    const status = z.enum(["PRESENT", "ABSENT", "EXCUSED"]).safeParse(form.get(`status-${e.id}`));
    return status.success ? [{ enrolmentId: e.id, status: status.data }] : [];
  });
  if (!marks.length) back(returnTo, "error", "Mark at least one student.");
  await prisma.$transaction(marks.map((m) => prisma.attendance.upsert({
    where: { sessionId_enrolmentId: { sessionId, enrolmentId: m.enrolmentId } },
    create: { sessionId, enrolmentId: m.enrolmentId, status: m.status },
    update: { status: m.status },
  })));
  const present = marks.filter((m) => m.status === "PRESENT").length;
  await audit({ actor: user, action: "attendance.recorded", summary: `${user.name} recorded attendance for "${session.title}" (${classLabel(cls)}): ${present} of ${marks.length} present`, entityType: "session", entityId: sessionId });
  back(returnTo, "ok", `Attendance saved: ${present} of ${marks.length} present.`);
}

// ---- Practical sign-off ----

export async function signOffPracticalAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const lessonId = String(form.get("lessonId") ?? "");
  const returnTo = `/teach/${classId}/practical/${lessonId}`;
  const { user, cls } = await requireStaff(classId, "sessions.manage");
  const lesson = await prisma.lesson.findFirst({ where: { id: lessonId, kind: "PRACTICAL", status: "PUBLISHED", module: { courseId: cls.courseId } } });
  if (!lesson) back(`/teach/${classId}`, "error", "That practical lesson is not published in this course.");

  const enrolments = await prisma.enrolment.findMany({ where: { classId, status: "ACTIVE" }, include: { progress: { where: { lessonId } } } });
  const add = enrolments.filter((e) => form.get(`done-${e.id}`) === "on" && e.progress.length === 0);
  const remove = enrolments.filter((e) => form.get(`done-${e.id}`) !== "on" && e.progress.length > 0);
  await prisma.$transaction([
    ...add.map((e) => prisma.lessonProgress.create({ data: { enrolmentId: e.id, lessonId, signedOffById: user.id } })),
    ...remove.map((e) => prisma.lessonProgress.delete({ where: { enrolmentId_lessonId: { enrolmentId: e.id, lessonId } } })),
  ]);
  if (add.length || remove.length) {
    await audit({
      actor: user, action: "learning.practical_signed_off",
      summary: `${user.name} updated sign-off for the practical "${lesson.title}" (${classLabel(cls)}): ${add.length} signed off${remove.length ? `, ${remove.length} removed` : ""}`,
      entityType: "lesson", entityId: lessonId, meta: { added: add.map((e) => e.id), removed: remove.map((e) => e.id) },
    });
  }
  back(returnTo, "ok", "Sign-off saved.");
}

// ---- Announcements ----

const announcementSchema = z.object({ title: text(120, "Give the announcement a title."), body: text(2000, "Write the announcement.") });

export async function postAnnouncementAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}`;
  const { user, cls } = await requireStaff(classId, "announcements.post");
  const parsed = announcementSchema.safeParse({ title: value(form, "title"), body: value(form, "body") });
  if (!parsed.success) back(returnTo, "error", firstProblem(parsed.error));
  const a = await prisma.announcement.create({ data: { classId, authorId: user.id, ...parsed.data } });
  await audit({ actor: user, action: "announcement.posted", summary: `${user.name} posted "${a.title}" to ${classLabel(cls)}`, entityType: "announcement", entityId: a.id });
  await notify(await classMemberIds(classId), { title: `${cls.course.title}: ${a.title}`, body: a.body, href: `/learn/${classId}` });
  back(returnTo, "ok", "Announcement posted.");
}
