"use server";

import { createHash } from "node:crypto";
import { mayAddLessonFiles } from "@/lib/lesson-files";
import { prisma } from "@/lib/db";
import { isWordy, lessonTaskFor, plainWords, readOrder, severalOrders, usableWords, WORDS_IN } from "@/lib/assistant-orders";
import { readTasks, type TaskAsk } from "@/lib/assistant-tasks";
import { askGrandpa, cleanAnswer, STAFF_LIMITS, STAFF_PREFIX } from "@/lib/assistant";
import { formatDateTime } from "@/lib/format";
import { teachingAgenda } from "@/lib/home";
import { isOffice, isStaff, isTeaching } from "@/lib/message-rules";
import { unreadMessageCount } from "@/lib/messages";
import { APPROVAL_LABEL, can, canDecide, ROLE_LABEL, supportCategoriesFor, visibleApprovalTypes } from "@/lib/permissions";
import { getCurrentUser, type CurrentUser } from "@/lib/session";
import { STAFF_ANSWER_MAX, staffAskSchema, staffMessages, wordsFor } from "@/lib/staff-assistant";

export type AssistantReply = { answer: string; tasks?: TaskAsk[] } | { reason: "off" | "busy" | "unavailable" | "invalid" | "signed-out" };

const MINUTE = 60_000;
const NOW = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Monrovia" });

// What is waiting for this person: class names and counts only. Students' names, phone numbers,
// marks and messages are never sent to Grandpa AI.
async function workSummary(user: CurrentUser): Promise<string> {
  const lines = [`Now: ${NOW.format(new Date())} (Liberia time).`, `Signed in: ${user.name}, ${ROLE_LABEL[user.role]}.`];
  const [messages, notifications] = await Promise.all([
    unreadMessageCount(user.id),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  lines.push(`Unread messages: ${messages}. Unread notifications: ${notifications}.`);

  if (isTeaching(user.role)) {
    const classes = await teachingAgenda(user.id, user.role);
    if (!classes.length) lines.push("No classes are assigned to them yet.");
    const open = classes.length
      ? await prisma.assessment.findMany({ where: { classId: { in: classes.map((c) => c.classId) }, status: "OPEN" }, select: { classId: true, title: true, dueAt: true } })
      : [];
    for (const c of classes) {
      const parts = [`${c.students} active students`];
      if (user.role === "LECTURER") parts.push(`${c.toMark} pieces of work waiting to be marked`);
      const due = open.filter((a) => a.classId === c.classId).map((a) => `${a.title}${a.dueAt ? ` (due ${formatDateTime(a.dueAt)})` : ""}`);
      if (due.length) parts.push(`open assessments: ${due.join("; ")}`);
      parts.push(c.sessions.length ? `coming sessions: ${c.sessions.map((s) => `${s.title} on ${formatDateTime(s.startsAt)} (${s.kind === "PRACTICAL" ? "practical" : "online"})`).join("; ")}` : "no sessions in the next two weeks");
      lines.push(`Class ${c.label}: ${parts.join(", ")}.`);
    }
  }

  const types = visibleApprovalTypes(user.role).filter((t) => canDecide(user.role, t));
  if (types.length) {
    const pending = await prisma.approvalRequest.groupBy({ by: ["type"], where: { status: "PENDING", type: { in: types } }, _count: { _all: true } });
    lines.push(pending.length
      ? `Approvals waiting for their decision: ${pending.map((p) => `${APPROVAL_LABEL[p.type]}: ${p._count._all}`).join(", ")}.`
      : "No approvals are waiting for their decision.");
  }
  if (can(user.role, "content.review")) lines.push(`New lessons to check: ${await prisma.lesson.count({ where: { status: "PUBLISHED", checkedAt: null } })}.`);
  const categories = supportCategoriesFor(user.role);
  if (categories.length) {
    lines.push(`Help desk requests waiting for a reply: ${await prisma.supportTicket.count({ where: { status: "OPEN", category: { in: categories } } })}.`);
  }
  if (user.role === "FINANCE" || user.role === "ADMIN") {
    lines.push(`Payments reported by students and waiting to be checked: ${await prisma.payment.count({ where: { status: "SUBMITTED" } })}.`);
  }
  if (isOffice(user.role)) {
    const [classes, intakes, coming] = await Promise.all([
      prisma.courseClass.count({ where: { status: { not: "ENDED" } } }),
      prisma.intake.findMany({ where: { status: "OPEN" }, select: { name: true } }),
      prisma.intake.findMany({ where: { startDate: { gt: new Date() } }, orderBy: { startDate: "asc" }, take: 6, select: { name: true } }),
    ]);
    lines.push(`Running classes: ${classes}. Intakes open for applications: ${intakes.map((i) => i.name).join(", ") || "none"}. Coming intakes: ${coming.map((i) => i.name).join(", ") || "none"}.`);
  }
  return lines.join("\n");
}

const READY = "Check the details, change anything that is not right, then press the button.";
// Long enough for a lesson to be written.
const STAFF_SECONDS = 45;

export async function askStaffAssistant(input: unknown): Promise<AssistantReply> {
  const user = await getCurrentUser();
  if (!user) return { reason: "signed-out" };
  if (!isStaff(user.role)) return { reason: "off" };
  const parsed = staffAskSchema.safeParse(input);
  if (!parsed.success) return { reason: "invalid" };
  if (!process.env.GRANDPA_API_KEY) return { reason: "off" };

  // Counted by account (as a one-way code), separately from the public website's share.
  const visitor = `${STAFF_PREFIX}${createHash("sha256").update(`${process.env.BETTER_AUTH_SECRET ?? ""}:staff:${user.id}`).digest("hex").slice(0, 32)}`;
  const now = Date.now();
  const [recent, today] = await Promise.all([
    prisma.assistantQuestion.count({ where: { visitor, createdAt: { gte: new Date(now - 10 * MINUTE) } } }),
    prisma.assistantQuestion.count({ where: { visitor, createdAt: { gte: new Date(now - 1440 * MINUTE) } } }),
  ]);
  if (recent >= STAFF_LIMITS.perTenMinutes || today >= STAFF_LIMITS.perDay) return { reason: "busy" };
  await prisma.assistantQuestion.create({ data: { visitor } });
  // Old rows are only needed for the limits above.
  await prisma.assistantQuestion.deleteMany({ where: { createdAt: { lt: new Date(now - 2 * 1440 * MINUTE) } } });

  const attached = mayAddLessonFiles(user.role) ? parsed.data.attached ?? [] : [];
  const asked = parsed.data.question;
  let order = readOrder(asked, user.role);
  if (attached.length) [order] = lessonTaskFor(asked, order ? [order] : [], user.role);

  // A clear order: its form opens at once, and Grandpa AI is asked only for the words.
  if (order && (order.kind === "create_practice_course" || !severalOrders(asked))) {
    if (isWordy(order.kind) && !order.args[WORDS_IN[order.kind]] && !(order.kind === "create_assessment" && order.args.type === "quiz") && !(attached.length && !order.args.title)) {
      const lesson = order.kind === "write_lesson";
      const written = await askGrandpa(wordsFor(order.kind, asked, user.role), { maxTokens: lesson ? 1400 : 500, maxChars: 3000, seconds: STAFF_SECONDS });
      const words = "raw" in written ? usableWords(lesson ? written.raw : written.answer) : null;
      const text = words ?? plainWords(order.kind, asked);
      if (text) order.args[WORDS_IN[order.kind]] = text;
      if (!words) return { answer: "The form is ready, but Grandpa AI could not write the words just now. Write or change them yourself, then press the button.", tasks: [order] };
    }
    return { answer: READY, tasks: [order] };
  }

  // Grandpa AI is told only how many files there are, never their names or what is in them.
  const files = attached.length;
  const question = files ? `${asked}\n(They attached ${files} ${files === 1 ? "file" : "files"} for a lesson: ${attached.join(", ")}.)` : asked;
  const reply = await askGrandpa(staffMessages({ ...parsed.data, question }, user.role, await workSummary(user)), { maxTokens: 1200, maxChars: STAFF_ANSWER_MAX, seconds: STAFF_SECONDS });
  const read = "raw" in reply ? readTasks(reply.raw, user.role) : { text: "", tasks: [] };
  if (files) read.tasks = lessonTaskFor(asked, read.tasks, user.role);
  if (read.tasks.length) return { answer: cleanAnswer(read.text, 600) ?? READY, tasks: read.tasks };
  if (order) return { answer: READY, tasks: [order] };
  if ("reason" in reply) return reply;
  return { answer: cleanAnswer(read.text, STAFF_ANSWER_MAX) ?? "I could not prepare that. Please say it another way, with the names in full." };
}
