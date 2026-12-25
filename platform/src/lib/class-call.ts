import { randomBytes } from "node:crypto";
import { CALL_HOURS, callUrl, type LiveCall } from "@/lib/call-rules";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";

// Where a call takes place: a class chat, or a private or group conversation.
export type CallPlace = { classId: string } | { conversationId: string };

export const newRoom = () => `TIME-Call-${randomBytes(16).toString("hex")}`;

// The call going on there now, if there is one. Its link is only for the people of that chat: check that first.
export async function liveCall(place: CallPlace, db: Pick<Prisma.TransactionClient, "classCall"> = prisma): Promise<LiveCall | null> {
  const call = await db.classCall.findFirst({
    where: { ...place, endedAt: null, startedAt: { gt: new Date(Date.now() - CALL_HOURS * 3_600_000) } },
    orderBy: { startedAt: "desc" }, include: { startedBy: { select: { name: true } } },
  });
  return call && { id: call.id, kind: call.kind, by: call.startedBy?.name ?? "A removed account", url: callUrl(call.room, call.kind) };
}
