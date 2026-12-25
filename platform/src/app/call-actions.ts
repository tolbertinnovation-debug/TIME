"use server";

import { randomBytes } from "node:crypto";
import { audit } from "@/lib/audit";
import { CALL_LABEL, isCallKind, type CallKind, type LiveCall } from "@/lib/call-rules";
import { classLabel } from "@/lib/academics";
import { liveCall } from "@/lib/class-call";
import { chatPlace, roomHref, roomMembers } from "@/lib/class-chat";
import { prisma } from "@/lib/db";
import { notify } from "@/lib/notify";
import { getCurrentUser } from "@/lib/session";

type Result = { call: LiveCall | null } | { error: string };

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
  const started = await prisma.$transaction(async (tx) => {
    // Two people pressing at the same moment must end up in one call.
    await tx.$queryRaw`SELECT id FROM course_class WHERE id = ${classId} FOR UPDATE`;
    if (await liveCall(classId, tx)) return false;
    await tx.classCall.create({ data: { classId, kind, startedById: user.id, room: `TIME-Class-${randomBytes(16).toString("hex")}` } });
    await tx.classChatMessage.create({ data: { classId, authorId: user.id, body: `Started a ${CALL_LABEL[kind].toLowerCase()}. Tap Join at the top of this chat.` } });
    return true;
  });
  if (started) {
    const cls = await prisma.courseClass.findUniqueOrThrow({ where: { id: classId }, include: { course: true, intake: true } });
    await audit({ actor: user, action: "class_call.started", summary: `${user.name} started a ${CALL_LABEL[kind].toLowerCase()} in ${classLabel(cls)}`, entityType: "class", entityId: classId });
    await notify((await roomMembers(classId)).filter((id) => id !== user.id), { title: `${CALL_LABEL[kind]} now: ${cls.course.title}`, body: `${user.name} started a call for your class. Open the class chat and tap Join.`, href: roomHref(classId) });
  }
  return { call: await liveCall(classId) };
}

export async function endCallAction(classId: string, callId: string): Promise<Result> {
  const user = await staffOf(classId);
  if (!user) return { error: "Only the class staff can end a call." };
  const { count } = await prisma.classCall.updateMany({ where: { id: String(callId), classId, endedAt: null }, data: { endedAt: new Date() } });
  if (count) await audit({ actor: user, action: "class_call.ended", summary: `${user.name} ended a class call`, entityType: "class", entityId: classId });
  return { call: await liveCall(classId) };
}
