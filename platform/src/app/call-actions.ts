"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { back } from "@/lib/action-helpers";
import { audit } from "@/lib/audit";
import { CALL_LABEL, isCallKind, type CallKind, type LiveCall } from "@/lib/call-rules";
import { classLabel } from "@/lib/academics";
import { clearEmptyCall, declineCall, endCalls, liveCall, newRoom, openCall } from "@/lib/class-call";
import { callPass, whoIsIn } from "@/lib/livekit";
import { chatPlace, roomHref, roomMembers } from "@/lib/class-chat";
import { prisma } from "@/lib/db";
import { notify } from "@/lib/notify";
import { ringPhones } from "@/lib/push";
import { directConversation, sendChat, writableAmong } from "@/lib/messages";
import { isBlockedBetween } from "@/lib/people";
import { getCurrentUser, requireUser, type CurrentUser } from "@/lib/session";

type Result = { call: LiveCall | null } | { error: string };

// Rings the phones of these people, also with the app closed. Only calls inside the platform ring.
const ring = (people: string[], call: LiveCall | null) => { if (call?.inside) after(() => ringPhones(people, { type: "call", id: call.id })); };

async function staffOf(classId: unknown) {
  const user = await getCurrentUser();
  if (!user || typeof classId !== "string") return null;
  return (await chatPlace(user, classId))?.staff ? user : null;
}

// Starts a call for the class and tells everyone in it. If one is already going on, that one is given.
export async function startCallAction(classId: string, kind: CallKind): Promise<Result> {
  const user = await staffOf(classId);
  if (!user) return { error: "Only the class staff can start a call." };
  if (!isCallKind(kind)) return { error: "Choose a voice call or a video call." };
  await clearEmptyCall({ classId }, user.id);
  const started = await prisma.$transaction(async (tx) => {
    // Two people pressing at the same moment must end up in one call.
    await tx.$queryRaw`SELECT id FROM course_class WHERE id = ${classId} FOR UPDATE`;
    if (await liveCall({ classId }, tx)) return false;
    await tx.classCall.create({ data: { classId, kind, startedById: user.id, room: newRoom() } });
    await tx.classChatMessage.create({ data: { classId, authorId: user.id, body: `Started a ${CALL_LABEL[kind].toLowerCase()}. Tap Join at the top of this chat.` } });
    return true;
  });
  if (started) {
    const cls = await prisma.courseClass.findUniqueOrThrow({ where: { id: classId }, include: { course: true, intake: true } });
    await audit({ actor: user, action: "class_call.started", summary: `${user.name} started a ${CALL_LABEL[kind].toLowerCase()} in ${classLabel(cls)}`, entityType: "class", entityId: classId });
    const others = (await roomMembers(classId)).filter((id) => id !== user.id);
    ring(others, await liveCall({ classId }));
    await notify(others, { title: `${CALL_LABEL[kind]} now: ${cls.course.title}`, body: `${user.name} started a call for your class. Open the class chat and tap Join.`, href: roomHref(classId) });
  }
  return { call: await liveCall({ classId }) };
}

export async function endCallAction(classId: string, callId: string): Promise<Result> {
  const user = await staffOf(classId);
  if (!user) return { error: "Only the class staff can end a call." };
  if (await endCalls({ id: String(callId), classId })) await audit({ actor: user, action: "class_call.ended", summary: `${user.name} ended a class call`, entityType: "class", entityId: classId });
  return { call: await liveCall({ classId }) };
}

// ---- Private and group conversations: anyone in one may call the others ----

async function callChat(user: CurrentUser, conversationId: string, kind: unknown): Promise<Result> {
  if (!isCallKind(kind)) return { error: "Choose a voice call or a video call." };
  const mine = await prisma.conversation.findFirst({ where: { id: conversationId, members: { some: { userId: user.id } } }, select: { title: true, members: { select: { userId: true } } } });
  if (!mine) return { error: "That conversation is not yours." };
  await clearEmptyCall({ conversationId }, user.id);
  const going = await liveCall({ conversationId });
  if (going) return { call: going };
  // The same rules as writing: not to someone who blocked you, and not too many in an hour.
  const sent = await sendChat(user, { conversationId }, `Started a ${CALL_LABEL[kind].toLowerCase()}. Tap Join at the top of this chat.`, undefined, undefined, false);
  if (!sent.ok) return { error: sent.error };
  const started = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM conversation WHERE id = ${conversationId} FOR UPDATE`;
    if (await liveCall({ conversationId }, tx)) return false;
    await tx.classCall.create({ data: { conversationId, kind, startedById: user.id, room: newRoom() } });
    return true;
  });
  // Private calls are not written in the activity log, as private messages are not.
  const others = mine.members.map((m) => m.userId).filter((id) => id !== user.id);
  if (started) ring(others, await liveCall({ conversationId }));
  if (started) await notify(others, { title: `${CALL_LABEL[kind]} from ${user.name}`, body: `${mine.title ? `For the group "${mine.title}". ` : ""}Open the chat and tap Join.`, href: `/messages/${conversationId}` });
  return { call: await liveCall({ conversationId }) };
}

export async function startChatCallAction(conversationId: string, kind: CallKind): Promise<Result> {
  const user = await getCurrentUser();
  return user && typeof conversationId === "string" ? callChat(user, conversationId, kind) : { error: "Sign in first." };
}

export async function endChatCallAction(conversationId: string, callId: string): Promise<Result> {
  const user = await getCurrentUser();
  if (!user || typeof conversationId !== "string") return { error: "Sign in first." };
  const mine = await prisma.conversation.findFirst({ where: { id: conversationId, members: { some: { userId: user.id } } }, select: { directKey: true } });
  if (!mine) return { error: "That conversation is not yours." };
  // In a group, only the person who started a call ends it for everyone.
  await endCalls({ id: String(callId), conversationId, ...(mine.directKey ? {} : { startedById: user.id }) });
  return { call: await liveCall({ conversationId }) };
}

// The call buttons on a person's profile: opens the chat with them, with the call ready to join.
export async function callPersonAction(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("userId") ?? "");
  const profile = `/people/${encodeURIComponent(id)}`;
  if (!(await writableAmong(user, [id])).has(id) || (await isBlockedBetween(user.id, id))) back(profile, "error", "You cannot call this person.");
  const conversationId = await directConversation(user.id, id);
  const result = await callChat(user, conversationId, form.get("kind"));
  if ("error" in result) back(profile, "error", result.error);
  redirect(result.call?.inside ? result.call.url : `/messages/${conversationId}`);
}

// ---- A call inside the platform (the call screen) ----

// The pass that lets this person in. Every check is made again at the moment of joining.
export async function joinCallAction(callId: string): Promise<{ url: string; token: string } | { error: string }> {
  const user = await getCurrentUser();
  const call = user && (await openCall(user, String(callId)));
  if (!call) return { error: "This call is over." };
  // Their other phones stop ringing.
  if (user.id !== call.startedById) after(() => ringPhones([user.id], { type: "answered", id: call.id }));
  return (await callPass(call.room, user.id)) ?? { error: "Calls are not set up yet." };
}

export async function endOpenCallAction(callId: string): Promise<void> {
  const user = await getCurrentUser();
  const call = user && (await openCall(user, String(callId)));
  if (!user || !call?.mayEnd) return;
  if ((await endCalls({ id: call.id })) && call.href.startsWith("/classroom/")) {
    await audit({ actor: user, action: "class_call.ended", summary: `${user.name} ended a class call`, entityType: "class", entityId: call.href.slice("/classroom/".length) });
  }
}

// Leaving: a call between two people is over; any other goes on until the last person has left.
export async function leaveCallAction(callId: string): Promise<void> {
  const user = await getCurrentUser();
  const call = user && (await openCall(user, String(callId)));
  if (!call) return;
  if (call.direct || (await whoIsIn(call.room))?.every((id) => id === user.id)) await endCalls({ id: call.id });
}

// Declining a private call hangs up on the caller.
export async function declineCallAction(callId: string): Promise<void> {
  const user = await getCurrentUser();
  if (user) await declineCall(user, String(callId));
}
