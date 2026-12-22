import { prisma } from "@/lib/db";
import { ONLINE_FOR, presence, type Presence } from "@/lib/presence-rules";

// Records that the person is using the platform now. Written directly, so that being online does
// not count as a change to their account.
export async function markSeen(userId: string) {
  await prisma.$executeRaw`UPDATE "user" SET "lastSeenAt" = (now() AT TIME ZONE 'UTC') WHERE id = ${userId}`;
}

// How recently each of these people was here. Only ask for people the viewer may write to, so that
// nobody who has been blocked can watch the person who blocked them.
export async function presenceFor(ids: Iterable<string>): Promise<Map<string, Presence>> {
  const rows = await prisma.user.findMany({ where: { id: { in: [...ids] }, status: "ACTIVE" }, select: { id: true, lastSeenAt: true, showActive: true } });
  return new Map(rows.map((r) => [r.id, presence(r.lastSeenAt, r.showActive)]));
}

// How many others are using the platform now (only the number: nobody is named).
export async function activeCount(viewerId: string): Promise<number> {
  return prisma.user.count({ where: { id: { not: viewerId }, status: "ACTIVE", showActive: true, lastSeenAt: { gt: new Date(Date.now() - ONLINE_FOR) } } });
}
