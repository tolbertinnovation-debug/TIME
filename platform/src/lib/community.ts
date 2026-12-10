// The TIME Community: one chat room for every student and staff member across all of TIME's schools.
// The TIME office posts announcements there; everyone is notified of those.
import { chatInclude, toChatItem, type ChatItem } from "@/lib/chat-items";
import { prisma } from "@/lib/db";
import { isStaff } from "@/lib/message-rules";
import { blockedBy } from "@/lib/people";
import { can, ROLE_LABEL, type Role } from "@/lib/permissions";
import type { CurrentUser } from "@/lib/session";

export const COMMUNITY_HREF = "/community";
const LOCK_KEY = "community.locked";
// Students write at most this many messages a minute in the Community, so one person cannot flood it.
export const COMMUNITY_PER_MINUTE = 6;

export type CommunityPlace = { staff: boolean; moderate: boolean; announce: boolean };

// Everyone with an active account belongs to the Community.
export function communityPlace(user: CurrentUser): CommunityPlace {
  return { staff: isStaff(user.role), moderate: can(user.role, "people.moderate"), announce: can(user.role, "community.announce") };
}

export async function communityLocked(): Promise<boolean> {
  return (await prisma.setting.findUnique({ where: { key: LOCK_KEY } }))?.value === "1";
}

export async function setCommunityLocked(locked: boolean) {
  await prisma.setting.upsert({ where: { key: LOCK_KEY }, create: { key: LOCK_KEY, value: locked ? "1" : "0" }, update: { value: locked ? "1" : "0" } });
}

const badge = (a: { role: string }) => (a.role === "STUDENT" ? "" : ROLE_LABEL[a.role as Role] ?? "");

// The latest messages, oldest first; or, with since, every message added or changed after that moment.
export async function communityItems(viewerId: string, since?: Date): Promise<ChatItem[]> {
  const [rows, blocked] = await Promise.all([
    prisma.communityMessage.findMany({
      where: since ? { updatedAt: { gt: since } } : {},
      orderBy: { createdAt: since ? "asc" : "desc" },
      take: since ? 200 : 150,
      include: chatInclude,
    }),
    blockedBy(viewerId),
  ]);
  const ordered = since ? rows : rows.reverse();
  return ordered.filter((m) => !m.authorId || !blocked.has(m.authorId)).map((m) => toChatItem(m, badge));
}

// The latest announcements, newest first, for the side of the Community page and the home page.
export async function latestAnnouncements(take = 3) {
  return prisma.communityMessage.findMany({
    where: { announcement: true, hiddenAt: null },
    orderBy: { createdAt: "desc" },
    take,
    include: { author: { select: { name: true, role: true } } },
  });
}

export async function markCommunityRead(userId: string) {
  const now = new Date();
  await prisma.$transaction([
    prisma.communityRead.upsert({ where: { userId }, create: { userId, lastReadAt: now }, update: { lastReadAt: now } }),
    prisma.notification.updateMany({ where: { userId, href: COMMUNITY_HREF, readAt: null }, data: { readAt: now } }),
  ]);
}

// Messages from others since the person last looked. A new account counts only what came after it joined.
export async function communityUnread(userId: string): Promise<number> {
  const [read, me, blocked] = await Promise.all([
    prisma.communityRead.findUnique({ where: { userId } }),
    prisma.user.findUnique({ where: { id: userId }, select: { createdAt: true } }),
    blockedBy(userId),
  ]);
  const from = read?.lastReadAt ?? me?.createdAt ?? new Date();
  return prisma.communityMessage.count({
    where: { hiddenAt: null, createdAt: { gt: from }, OR: [{ authorId: null }, { authorId: { notIn: [userId, ...blocked] } }] },
  });
}

// An announcement reaches everyone with an active account as a notification of its own.
export async function notifyAnnouncement(authorId: string, authorName: string, body: string) {
  const people = await prisma.user.findMany({ where: { status: "ACTIVE", id: { not: authorId } }, select: { id: true } });
  for (let i = 0; i < people.length; i += 1000) {
    await prisma.notification.createMany({
      data: people.slice(i, i + 1000).map((p) => ({ userId: p.id, href: COMMUNITY_HREF, title: `Announcement from ${authorName}`.slice(0, 140), body: body.slice(0, 500) })),
    });
  }
  return people.length;
}
