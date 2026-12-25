import { CALL_HOURS, callUrl, type LiveCall } from "@/lib/call-rules";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";

// The call going on in a class now, if there is one. Its link is only for people of the class: check chatPlace first.
export async function liveCall(classId: string, db: Pick<Prisma.TransactionClient, "classCall"> = prisma): Promise<LiveCall | null> {
  const call = await db.classCall.findFirst({
    where: { classId, endedAt: null, startedAt: { gt: new Date(Date.now() - CALL_HOURS * 3_600_000) } },
    orderBy: { startedAt: "desc" }, include: { startedBy: { select: { name: true } } },
  });
  return call && { id: call.id, kind: call.kind, by: call.startedBy?.name ?? "The class staff", url: callUrl(call.room, call.kind) };
}
