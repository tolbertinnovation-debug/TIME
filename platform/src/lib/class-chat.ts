// The class chat: one room per class, for its enrolled students and its lecturers and facilitators.
import { after } from "next/server";
import { alertPhones } from "@/lib/push";
import { classAccess } from "@/lib/class-access";
import { prisma } from "@/lib/db";
import { classLabel } from "@/lib/academics";
import { chatInclude, toChatItem, type ChatItem } from "@/lib/chat-items";
import { blockedBy } from "@/lib/people";
import { accessProblem, feeStatuses, feeStatusOf } from "@/lib/fees-data";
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

export type { ChatItem } from "@/lib/chat-items";

async function badges(classId: string): Promise<Map<string, string>> {
  const staff = await prisma.classStaff.findMany({ where: { classId }, select: { userId: true, role: true } });
  return new Map(staff.map((s) => [s.userId, s.role === "LECTURER" ? "Lecturer" : "Facilitator"]));
}

// The latest messages, oldest first; or, with since, every message added or changed after that moment.
export async function chatItems(classId: string, viewerId: string, since?: Date): Promise<ChatItem[]> {
  const [rows, staff, blocked] = await Promise.all([
    prisma.classChatMessage.findMany({
      where: since ? { classId, updatedAt: { gt: since } } : { classId },
      orderBy: { createdAt: since ? "asc" : "desc" },
      take: since ? 200 : 150,
      include: chatInclude,
    }),
    badges(classId),
    blockedBy(viewerId),
  ]);
  const ordered = since ? rows : rows.reverse();
  // Messages from someone the viewer blocked are left out of what they see.
  return ordered
    .filter((m) => !m.authorId || !blocked.has(m.authorId))
    .map((m) => toChatItem(m, (a) => staff.get(a.id) ?? (a.role === "ADMIN" ? "Administrator" : "")));
}

export const roomHref = (classId: string) => `/classroom/${classId}`;

export async function markChatRead(classId: string, userId: string) {
  const now = new Date();
  await prisma.$transaction([
    prisma.classChatRead.upsert({ where: { classId_userId: { classId, userId } }, create: { classId, userId, lastReadAt: now }, update: { lastReadAt: now } }),
    // Having seen the room, its "new messages" notification is read too.
    prisma.notification.updateMany({ where: { userId, href: roomHref(classId), readAt: null }, data: { readAt: now } }),
  ]);
}

// Everyone who belongs in a class's room: its lecturers and facilitators (in that role), and its
// enrolled students whose fees allow access.
export async function roomMembers(classId: string): Promise<string[]> {
  const [staff, enrolments] = await Promise.all([
    prisma.classStaff.findMany({ where: { classId, user: { status: "ACTIVE" } }, select: { userId: true, role: true, user: { select: { role: true } } } }),
    prisma.enrolment.findMany({ where: { classId, status: "ACTIVE", user: { status: "ACTIVE" } }, select: { id: true, userId: true } }),
  ]);
  const fees = await feeStatuses(enrolments.map((e) => e.id));
  return [...new Set([
    ...staff.filter((s) => s.user.role === s.role).map((s) => s.userId),
    ...enrolments.filter((e) => fees.get(e.id)?.hasAccess).map((e) => e.userId),
  ])];
}

// Tells everyone in the room that something was said. One unread notice per room at a time, so a
// busy chat does not fill anyone's notifications; it is marked read when they open the room.
export async function announceChat(classId: string, authorId: string, authorName: string, body: string) {
  const cls = await prisma.courseClass.findUnique({ where: { id: classId }, select: { course: { select: { title: true } } } });
  if (!cls) return;
  const href = roomHref(classId);
  const members = (await roomMembers(classId)).filter((id) => id !== authorId);
  if (!members.length) return;
  const waiting = new Set((await prisma.notification.findMany({ where: { userId: { in: members }, href, readAt: null }, select: { userId: true } })).map((n) => n.userId));
  const fresh = members.filter((id) => !waiting.has(id));
  if (fresh.length) {
    await prisma.notification.createMany({
      data: fresh.map((userId) => ({ userId, href, title: `New messages in the ${cls.course.title} class chat`.slice(0, 140), body: `${authorName}: ${body}`.slice(0, 500) })),
    });
    after(() => alertPhones(fresh.map((userId) => ({ userId, type: "room", id: classId }))));
  }
}

// The rooms this person belongs to (as a student with access, or as the class's lecturer or facilitator).
export async function myRoomIds(user: CurrentUser): Promise<string[]> {
  const teaches = user.role === "LECTURER" || user.role === "FACILITATOR"
    ? (await prisma.classStaff.findMany({ where: { userId: user.id, role: user.role }, select: { classId: true } })).map((r) => r.classId)
    : [];
  const enrolments = await prisma.enrolment.findMany({ where: { userId: user.id, status: "ACTIVE" }, select: { id: true, classId: true } });
  const fees = await feeStatuses(enrolments.map((e) => e.id));
  return [...new Set([...teaches, ...enrolments.filter((e) => fees.get(e.id)?.hasAccess).map((e) => e.classId)])];
}

export type Room = { classId: string; title: string; label: string; unread: number; last: { author: string; body: string; at: Date; mine: boolean } | null };

// The person's class chats, for the Messages page: newest activity first.
export async function myRooms(user: CurrentUser): Promise<Room[]> {
  const ids = await myRoomIds(user);
  if (!ids.length) return [];
  const [classes, unread, lasts] = await Promise.all([
    prisma.courseClass.findMany({ where: { id: { in: ids } }, include: { course: true, intake: true } }),
    chatUnread(user.id, ids),
    Promise.all(ids.map((classId) => prisma.classChatMessage.findFirst({ where: { classId, hiddenAt: null }, orderBy: { createdAt: "desc" }, include: { author: { select: { name: true } } } }))),
  ]);
  const last = new Map(lasts.filter((m) => m).map((m) => [m!.classId, m!]));
  return classes
    .map((c) => {
      const m = last.get(c.id);
      return { classId: c.id, title: c.course.title, label: classLabel(c), unread: unread.get(c.id) ?? 0, last: m ? { author: m.author?.name ?? "A removed account", body: m.body, at: m.createdAt, mine: m.authorId === user.id } : null };
    })
    .sort((a, b) => (b.last?.at.getTime() ?? 0) - (a.last?.at.getTime() ?? 0));
}

// Messages from others this person has not seen yet, per class.
export async function chatUnread(userId: string, classIds: string[]): Promise<Map<string, number>> {
  if (!classIds.length) return new Map();
  const [readRows, blocked] = await Promise.all([prisma.classChatRead.findMany({ where: { userId, classId: { in: classIds } } }), blockedBy(userId)]);
  const reads = new Map(readRows.map((r) => [r.classId, r.lastReadAt]));
  const others = { OR: [{ authorId: null }, { authorId: { notIn: [userId, ...blocked] } }] };
  const counts = await Promise.all(classIds.map((classId) => prisma.classChatMessage.count({
    where: { classId, hiddenAt: null, ...others, ...(reads.has(classId) ? { createdAt: { gt: reads.get(classId)! } } : {}) },
  })));
  return new Map(classIds.map((id, i) => [id, counts[i]]));
}

// New class chat messages across all the person's rooms, for the count on Messages in the menu.
export async function unreadChatTotal(user: CurrentUser): Promise<number> {
  const ids = await myRoomIds(user);
  return [...(await chatUnread(user.id, ids)).values()].reduce((a, b) => a + b, 0);
}
