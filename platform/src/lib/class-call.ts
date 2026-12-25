import { randomBytes } from "node:crypto";
import { CALL_HOURS, callUrl, RING_SECONDS, type LiveCall } from "@/lib/call-rules";
import { chatPlace, myRoomIds, roomHref, roomMembers } from "@/lib/class-chat";
import { prisma } from "@/lib/db";
import { closeRoom, livekitKeys, whoIsIn } from "@/lib/livekit";
import { conversationName } from "@/lib/message-rules";
import { isBlockedBetween } from "@/lib/people";
import { ringPhones } from "@/lib/push";
import { photoUrl } from "@/lib/people-rules";
import type { CurrentUser } from "@/lib/session";
import type { Prisma } from "@/generated/prisma/client";

// Where a call takes place: a class chat, or a private or group conversation.
export type CallPlace = { classId: string } | { conversationId: string };

export const newRoom = () => `TIME-Call-${randomBytes(16).toString("hex")}`;
const going = () => ({ endedAt: null, startedAt: { gt: new Date(Date.now() - CALL_HOURS * 3_600_000) } });

// The call going on there now, if there is one. Its link is only for the people of that chat: check that first.
export async function liveCall(place: CallPlace, db: Pick<Prisma.TransactionClient, "classCall"> = prisma): Promise<LiveCall | null> {
  const call = await db.classCall.findFirst({ where: { ...place, ...going() }, orderBy: { startedAt: "desc" }, include: { startedBy: { select: { name: true } } } });
  if (!call) return null;
  const inside = Boolean(livekitKeys());
  return { id: call.id, kind: call.kind, by: call.startedBy?.name ?? "A removed account", byId: call.startedById, inside, url: inside ? `/call/${call.id}` : callUrl(call.room, call.kind) };
}

export async function endCalls(where: Prisma.ClassCallWhereInput): Promise<number> {
  const calls = await prisma.classCall.findMany({ where: { ...where, endedAt: null }, select: { id: true, room: true, startedAt: true, startedById: true, classId: true, conversation: { select: { members: { select: { userId: true } } } } } });
  if (!calls.length) return 0;
  await prisma.classCall.updateMany({ where: { id: { in: calls.map((c) => c.id) } }, data: { endedAt: new Date() } });
  await Promise.all(calls.map(async (c) => {
    await closeRoom(c.room);
    // Phones that may still be ringing stop, and show a missed call.
    if (Date.now() - c.startedAt.getTime() > (RING_SECONDS + 15) * 1000) return;
    const people = c.classId ? await roomMembers(c.classId) : c.conversation?.members.map((m) => m.userId) ?? [];
    await ringPhones(people.filter((id) => id !== c.startedById), { type: "ended", id: c.id });
  }));
  return calls.length;
}

// A call everybody left without ending it (a phone that lost its connection) must not stand in the way of a new one.
// Whoever started it and calls again has left it, so theirs need not ring out first.
export async function clearEmptyCall(place: CallPlace, callerId: string) {
  const call = await prisma.classCall.findFirst({ where: { ...place, ...going() }, orderBy: { startedAt: "desc" } });
  const wait = call?.startedById === callerId ? 5 : RING_SECONDS;
  if (!call || Date.now() - call.startedAt.getTime() < wait * 1000) return;
  if ((await whoIsIn(call.room))?.length === 0) await endCalls({ id: call.id });
}

export type CallPerson = { id: string; name: string; photo: string | null };
export type OpenCall = {
  id: string; room: string; kind: "VOICE" | "VIDEO"; startedById: string | null;
  // The chat it belongs to, to go back to.
  href: string; title: string;
  // Between two people: when one leaves, it is over.
  direct: boolean;
  // May end it for everyone.
  mayEnd: boolean;
  // Students join a class call with their microphone off.
  quiet: boolean;
  people: CallPerson[];
};

const face = { id: true, name: true, photoAt: true } as const;
const toPerson = (u: { id: string; name: string; photoAt: Date | null }): CallPerson => ({ id: u.id, name: u.name, photo: photoUrl(u.id, u.photoAt) });

// The call as this person may see it, or null when it is over or not theirs to join.
export async function openCall(user: CurrentUser, id: string): Promise<OpenCall | null> {
  const call = await prisma.classCall.findFirst({
    where: { id, ...going() },
    include: {
      class: { include: { course: true, staff: { include: { user: { select: face } } }, enrolments: { where: { status: "ACTIVE" }, include: { user: { select: face } } } } },
      conversation: { include: { members: { include: { user: { select: face } } } } },
    },
  });
  if (!call) return null;
  const base = { id: call.id, room: call.room, kind: call.kind, startedById: call.startedById };
  if (call.class) {
    const place = await chatPlace(user, call.class.id);
    if (!place) return null;
    // Administrators may join any class's call without being in its lists.
    const admins = await prisma.user.findMany({ where: { role: "ADMIN" }, select: face });
    const people = new Map([...admins, ...call.class.staff.map((s) => s.user), ...call.class.enrolments.map((e) => e.user)].map((u) => [u.id, toPerson(u)]));
    return { ...base, href: roomHref(call.class.id), title: `${call.class.course.title} class`, direct: false, mayEnd: Boolean(place.staff), quiet: !place.staff, people: [...people.values()] };
  }
  const c = call.conversation;
  if (!c || !c.members.some((m) => m.userId === user.id)) return null;
  const others = c.members.filter((m) => m.userId !== user.id);
  const direct = Boolean(c.directKey);
  if (direct && others[0] && (await isBlockedBetween(user.id, others[0].userId))) return null;
  return { ...base, href: `/messages/${c.id}`, title: conversationName(c.title, others.map((m) => m.user.name), c.members.length), direct, mayEnd: direct || call.startedById === user.id, quiet: false, people: c.members.map((m) => toPerson(m.user)) };
}

export type Ring = { id: string; kind: "VOICE" | "VIDEO"; from: string; photo: string | null; where: string | null; direct: boolean };

// The newest call that is ringing for this person: started in the last minute, by someone else, in one of their chats.
export async function ringingFor(user: CurrentUser): Promise<Ring | null> {
  const calls = await prisma.classCall.findMany({
    where: { endedAt: null, startedAt: { gt: new Date(Date.now() - RING_SECONDS * 1000) }, NOT: { startedById: user.id }, OR: [{ classId: { not: null } }, { conversation: { members: { some: { userId: user.id } } } }] },
    orderBy: { startedAt: "desc" }, take: 20,
    include: { startedBy: { select: face }, class: { select: { course: { select: { title: true } } } }, conversation: { select: { title: true, directKey: true } } },
  });
  if (!calls.length) return null;
  const rooms = calls.some((c) => c.classId) ? new Set(await myRoomIds(user)) : new Set<string>();
  const call = calls.find((c) => (c.classId ? rooms.has(c.classId) : true));
  if (!call) return null;
  const by = call.startedBy ? toPerson(call.startedBy) : null;
  return { id: call.id, kind: call.kind, from: by?.name ?? "TIME Learning", photo: by?.photo ?? null, where: call.class ? `${call.class.course.title} class` : call.conversation?.title ?? null, direct: Boolean(call.conversation?.directKey) };
}

// Declining a private call hangs up on the caller. A group or class call goes on without them.
export async function declineCall(user: CurrentUser, id: string) {
  const call = await openCall(user, id);
  if (call?.direct) await endCalls({ id: call.id });
}
