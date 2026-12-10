// The class chat: one room per class, for its enrolled students and its lecturers and facilitators.
import { classAccess } from "@/lib/class-access";
import { prisma } from "@/lib/db";
import { accessProblem, feeStatusOf } from "@/lib/fees-data";
import { classCan, type ClassAccess } from "@/lib/permissions";
import type { CurrentUser } from "@/lib/session";

export type ChatPlace = { staff: ClassAccess | null; moderate: boolean };

// Staff of the class (and administrators), and students who are enrolled and whose fees allow access.
export async function chatPlace(user: CurrentUser, classId: string): Promise<ChatPlace | null> {
  const access = await classAccess(user, classId);
  if (access) return { staff: access, moderate: classCan(access, "discussion.moderate") };
  const enrolment = await prisma.enrolment.findUnique({ where: { userId_classId: { userId: user.id, classId } } });
  if (!enrolment || enrolment.status !== "ACTIVE") return null;
  return accessProblem(await feeStatusOf(enrolment.id)) ? null : { staff: null, moderate: false };
}

export type ChatItem = {
  id: string;
  authorId: string | null;
  author: string;
  // "Lecturer", "Facilitator" or "Administrator"; empty for a student.
  badge: string;
  body: string;
  hidden: boolean;
  pinned: boolean;
  replyTo: { id: string; author: string; body: string } | null;
  createdAt: string;
};

const include = {
  author: { select: { id: true, name: true, role: true } },
  replyTo: { select: { id: true, body: true, hiddenAt: true, author: { select: { name: true } } } },
} as const;

async function badges(classId: string): Promise<Map<string, string>> {
  const staff = await prisma.classStaff.findMany({ where: { classId }, select: { userId: true, role: true } });
  return new Map(staff.map((s) => [s.userId, s.role === "LECTURER" ? "Lecturer" : "Facilitator"]));
}

type Row = Awaited<ReturnType<typeof rowsFor>>[number];
function rowsFor(classId: string, since?: Date) {
  return prisma.classChatMessage.findMany({
    where: since ? { classId, updatedAt: { gt: since } } : { classId },
    orderBy: { createdAt: since ? "asc" : "desc" },
    take: since ? 200 : 150,
    include,
  });
}

function toItem(m: Row, staff: Map<string, string>): ChatItem {
  // A removed message keeps its place but not its words.
  return {
    id: m.id,
    authorId: m.authorId,
    author: m.author?.name ?? "A removed account",
    badge: m.author ? staff.get(m.author.id) ?? (m.author.role === "ADMIN" ? "Administrator" : "") : "",
    body: m.hiddenAt ? "" : m.body,
    hidden: Boolean(m.hiddenAt),
    pinned: Boolean(m.pinnedAt) && !m.hiddenAt,
    replyTo: m.replyTo && !m.hiddenAt
      ? { id: m.replyTo.id, author: m.replyTo.author?.name ?? "A removed account", body: m.replyTo.hiddenAt ? "This message was removed." : m.replyTo.body.slice(0, 160) }
      : null,
    createdAt: m.createdAt.toISOString(),
  };
}

// The latest messages, oldest first; or, with since, every message added or changed after that moment.
export async function chatItems(classId: string, since?: Date): Promise<ChatItem[]> {
  const [rows, staff] = await Promise.all([rowsFor(classId, since), badges(classId)]);
  const ordered = since ? rows : rows.reverse();
  return ordered.map((m) => toItem(m, staff));
}

export async function markChatRead(classId: string, userId: string) {
  const now = new Date();
  await prisma.classChatRead.upsert({ where: { classId_userId: { classId, userId } }, create: { classId, userId, lastReadAt: now }, update: { lastReadAt: now } });
}

// Messages from others this person has not seen yet, per class.
export async function chatUnread(userId: string, classIds: string[]): Promise<Map<string, number>> {
  if (!classIds.length) return new Map();
  const reads = new Map((await prisma.classChatRead.findMany({ where: { userId, classId: { in: classIds } } })).map((r) => [r.classId, r.lastReadAt]));
  const counts = await Promise.all(classIds.map((classId) => prisma.classChatMessage.count({
    where: { classId, hiddenAt: null, OR: [{ authorId: null }, { authorId: { not: userId } }], ...(reads.has(classId) ? { createdAt: { gt: reads.get(classId)! } } : {}) },
  })));
  return new Map(classIds.map((id, i) => [id, counts[i]]));
}
