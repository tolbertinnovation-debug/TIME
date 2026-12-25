// Messages: private conversations between people on the platform.
// Students write to each other, to the staff of their classes and to the registrar and finance offices; lecturers and
// facilitators write to all staff and to the students in their classes; the office writes to anyone.
// Staff can also write to a whole class or a whole group of staff in one go.
import { after } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { classLabel } from "@/lib/academics";
import { prisma } from "@/lib/db";
import { isBlockedBetween } from "@/lib/people";
import { photoUrl } from "@/lib/people-rules";
import { alertPhones } from "@/lib/push";
import { presence } from "@/lib/presence-rules";
import {
  directKey,
  isOffice,
  isStaff,
  isTeaching,
  MESSAGE_MAX,
  ROLE_GROUPS,
  roleGroupsFor,
  STUDENT_OFFICE_ROLES,
  STUDENT_PER_HOUR,
  type RoleGroupKey,
} from "@/lib/message-rules";
import { ROLE_LABEL, type Role } from "@/lib/permissions";
import type { CurrentUser } from "@/lib/session";

export type Contact = { id: string; name: string; detail: string; photo: string | null; online: boolean; seen: string };
export type Group = { key: string; label: string; count: number };

// The classes whose students this person may write to as a group.
async function groupClasses(user: CurrentUser) {
  const where: Prisma.CourseClassWhereInput = { status: { not: "ENDED" } };
  if (isTeaching(user.role)) where.staff = { some: { userId: user.id, role: user.role } };
  else if (!isOffice(user.role)) return [];
  // The office sees every class, including the empty ones an intake creates; only those with students are groups.
  else where.enrolments = { some: { status: "ACTIVE" } };
  return prisma.courseClass.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: { course: true, intake: true, _count: { select: { enrolments: { where: { status: "ACTIVE", user: { status: "ACTIVE" } } } } } },
  });
}

// The people this person may start a conversation with.
function contactFilter(user: CurrentUser, classIds: string[]): Prisma.UserWhereInput {
  const base: Prisma.UserWhereInput = { status: "ACTIVE", id: { not: user.id } };
  if (isOffice(user.role)) return base;
  if (isTeaching(user.role)) {
    return { ...base, OR: [{ role: { not: "STUDENT" } }, { enrolments: { some: { status: "ACTIVE", classId: { in: classIds } } } }] };
  }
  // A student: other students, at TIME's every school, unless either has blocked the other; the
  // lecturers and facilitators of their classes; and the registrar and finance offices.
  return {
    ...base,
    OR: [
      { role: "STUDENT", blocking: { none: { blockedId: user.id } }, blockedBy: { none: { blockerId: user.id } } },
      { role: { in: [...STUDENT_OFFICE_ROLES] } },
      { role: { in: ["LECTURER", "FACILITATOR"] }, classStaff: { some: { class: { enrolments: { some: { userId: user.id, status: "ACTIVE" } } } } } },
    ],
  };
}

async function teachingClassIds(user: CurrentUser): Promise<string[]> {
  if (!isTeaching(user.role)) return [];
  return (await prisma.classStaff.findMany({ where: { userId: user.id, role: user.role }, select: { classId: true } })).map((r) => r.classId);
}

export async function contactsFor(user: CurrentUser): Promise<Contact[]> {
  const people = await prisma.user.findMany({
    where: contactFilter(user, await teachingClassIds(user)),
    orderBy: { name: "asc" },
    select: { id: true, name: true, role: true, studentNumber: true, photoAt: true, lastSeenAt: true, showActive: true },
  });
  // Student numbers are for staff; students see only each other's role.
  const numbers = isStaff(user.role);
  return people.map((p) => ({ id: p.id, name: p.name, photo: photoUrl(p.id, p.photoAt), ...presence(p.lastSeenAt, p.showActive), detail: `${ROLE_LABEL[p.role as Role]}${numbers && p.studentNumber ? ` · ${p.studentNumber}` : ""}` }));
}

export async function groupsFor(user: CurrentUser): Promise<Group[]> {
  const keys = roleGroupsFor(user.role);
  if (!keys.length) return [];
  const [classes, byRole] = await Promise.all([
    groupClasses(user),
    prisma.user.groupBy({ by: ["role"], where: { status: "ACTIVE", id: { not: user.id } }, _count: { _all: true } }),
  ]);
  const count = (roles: readonly string[]) => byRole.filter((r) => roles.includes(r.role)).reduce((n, r) => n + r._count._all, 0);
  return [
    ...classes.map((c) => ({ key: `class:${c.id}`, label: `Students in ${classLabel(c)}`, count: c._count.enrolments })),
    ...keys.map((k) => ({ key: k, label: ROLE_GROUPS[k].label, count: count(ROLE_GROUPS[k].roles) })),
  ];
}

// Turns what the sender ticked into people, checking each one is someone they may write to.
// Returns null when something ticked is not allowed (a changed role, or a tampered form).
export async function resolveRecipients(user: CurrentUser, personIds: string[], groupKeys: string[]): Promise<string[] | null> {
  const ids = new Set<string>();
  if (personIds.length) {
    const allowed = await prisma.user.findMany({
      where: { AND: [contactFilter(user, await teachingClassIds(user)), { id: { in: personIds } }] },
      select: { id: true },
    });
    if (allowed.length !== new Set(personIds).size) return null;
    allowed.forEach((u) => ids.add(u.id));
  }
  if (groupKeys.length) {
    const roleKeys = roleGroupsFor(user.role) as string[];
    const classIds = new Set((await groupClasses(user)).map((c) => c.id));
    for (const key of new Set(groupKeys)) {
      let members: { id: string }[];
      if (key.startsWith("class:") && classIds.has(key.slice(6))) {
        members = await prisma.user.findMany({ where: { status: "ACTIVE", enrolments: { some: { classId: key.slice(6), status: "ACTIVE" } } }, select: { id: true } });
      } else if (roleKeys.includes(key)) {
        members = await prisma.user.findMany({ where: { status: "ACTIVE", role: { in: [...ROLE_GROUPS[key as RoleGroupKey].roles] } }, select: { id: true } });
      } else return null;
      members.forEach((m) => ids.add(m.id));
    }
  }
  ids.delete(user.id);
  return [...ids];
}

// The one private conversation two people share, made the first time either writes.
export async function directConversation(a: string, b: string): Promise<string> {
  const key = directKey(a, b);
  const found = await prisma.conversation.findUnique({ where: { directKey: key }, select: { id: true } });
  if (found) return found.id;
  try {
    return (await prisma.conversation.create({ data: { directKey: key, members: { create: [{ userId: a }, { userId: b }] } }, select: { id: true } })).id;
  } catch (error) {
    // Both wrote at the same moment: use the one that was made.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return (await prisma.conversation.findUniqueOrThrow({ where: { directKey: key }, select: { id: true } })).id;
    }
    throw error;
  }
}

export async function groupConversation(title: string, memberIds: string[]): Promise<string> {
  return (await prisma.conversation.create({ data: { title, members: { create: [...new Set(memberIds)].map((userId) => ({ userId })) } }, select: { id: true } })).id;
}

// Adds a message and counts it as unread for everyone else in the conversation.
export async function postMessage(conversationId: string, authorId: string, body: string, id?: string, fileId?: string) {
  const now = new Date();
  await prisma.$transaction([
    prisma.conversationMessage.create({ data: { id, conversationId, authorId, body, fileId, createdAt: now } }),
    prisma.conversation.update({ where: { id: conversationId }, data: { lastAt: now } }),
    prisma.conversationMember.updateMany({ where: { conversationId, userId: { not: authorId } }, data: { unread: { increment: 1 } } }),
    prisma.conversationMember.updateMany({ where: { conversationId, userId: authorId }, data: { unread: 0 } }),
  ]);
}

// Tells the phones of the others in a conversation, once the sender has their answer.
function alertChat(id: string, authorId: string) {
  after(async () => {
    const others = await prisma.conversationMember.findMany({ where: { conversationId: id, userId: { not: authorId } }, select: { userId: true } });
    await alertPhones(others.map(({ userId }) => ({ userId, type: "chat", id })));
  });
}

export type Sent = { ok: true; conversationId: string } | { ok: false; status: number; error: string };
const refused = (status: number, error: string): Sent => ({ ok: false, status, error });

// One message in a private or group conversation: either one the sender is already in, or to one
// person they may write to. With a clientId (the phone's own id for the message), sending the
// same message again after a lost connection does not post it twice. A call rings by itself, so its
// message is sent without an alert.
export async function sendChat(user: CurrentUser, to: { conversationId?: string; toUserId?: string }, text: string, clientId?: string, fileId?: string, alert = true): Promise<Sent> {
  const body = text.trim();
  if (!body) return refused(400, "Write your message.");
  if (body.length > MESSAGE_MAX) return refused(400, `Keep your message under ${MESSAGE_MAX.toLocaleString("en")} characters.`);
  const id = clientId ? `m_${user.id}_${clientId}` : undefined;
  if (id) {
    const before = await prisma.conversationMessage.findUnique({ where: { id }, select: { conversationId: true } });
    if (before) return { ok: true, conversationId: before.conversationId };
  }

  let conversationId = to.conversationId;
  let other: string | undefined;
  if (conversationId) {
    const c = await prisma.conversation.findFirst({ where: { id: conversationId, members: { some: { userId: user.id } } }, select: { directKey: true, members: { select: { userId: true } } } });
    if (!c) return refused(404, "That conversation is not yours.");
    if (c.directKey) other = c.members.find((m) => m.userId !== user.id)?.userId;
  } else {
    other = to.toUserId;
    if (!other || !(await writableAmong(user, [other])).has(other)) return refused(403, "You cannot write to this person.");
  }
  if (other && (await isBlockedBetween(user.id, other))) return refused(403, "You can no longer write to this person.");
  if (!isStaff(user.role)) {
    const since = new Date(Date.now() - 60 * 60 * 1000);
    const recent = await prisma.conversationMessage.count({ where: { authorId: user.id, createdAt: { gte: since } } });
    if (recent >= STUDENT_PER_HOUR) return refused(429, "You have sent a lot of messages in the last hour. Please wait a little.");
  }
  conversationId ??= await directConversation(user.id, other!);
  try {
    await postMessage(conversationId, user.id, body, id, fileId);
    if (alert) alertChat(conversationId, user.id);
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
  }
  return { ok: true, conversationId };
}

// The same message to many people, each in their private conversation with the sender, in a few
// database steps rather than several per person (a whole class can be hundreds of people).
export async function postToEach(authorId: string, recipientIds: string[], body: string) {
  const keys = new Map(recipientIds.map((id) => [directKey(authorId, id), id]));
  await prisma.conversation.createMany({ data: [...keys.keys()].map((directKey) => ({ directKey })), skipDuplicates: true });
  const conversations = await prisma.conversation.findMany({ where: { directKey: { in: [...keys.keys()] } }, select: { id: true, directKey: true } });
  await prisma.conversationMember.createMany({
    data: conversations.flatMap((c) => [{ conversationId: c.id, userId: authorId }, { conversationId: c.id, userId: keys.get(c.directKey!)! }]),
    skipDuplicates: true,
  });
  const ids = conversations.map((c) => c.id);
  const now = new Date();
  await prisma.$transaction([
    prisma.conversationMessage.createMany({ data: ids.map((conversationId) => ({ conversationId, authorId, body, createdAt: now })) }),
    prisma.conversation.updateMany({ where: { id: { in: ids } }, data: { lastAt: now } }),
    prisma.conversationMember.updateMany({ where: { conversationId: { in: ids }, userId: { not: authorId } }, data: { unread: { increment: 1 } } }),
  ]);
  after(() => alertPhones(conversations.map((c) => ({ userId: keys.get(c.directKey!)!, type: "chat", id: c.id }))));
}

export async function unreadMessageCount(userId: string): Promise<number> {
  return (await prisma.conversationMember.aggregate({ where: { userId, unread: { gt: 0 } }, _sum: { unread: true } }))._sum.unread ?? 0;
}

// Which of these people this person may write to.
export async function writableAmong(user: CurrentUser, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rows = await prisma.user.findMany({ where: { AND: [contactFilter(user, await teachingClassIds(user)), { id: { in: ids } }] }, select: { id: true } });
  return new Set(rows.map((r) => r.id));
}
