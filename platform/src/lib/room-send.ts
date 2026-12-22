// Adding a message to a class chat or the TIME Community: the rules, whatever the message carries.
// Not server actions: the file a message points to is only ever set by the server.
import { audit } from "@/lib/audit";
import type { ChatResult } from "@/lib/chat-items";
import { CHAT_MAX, CHAT_PER_MINUTE } from "@/lib/chat-text";
import { announceChat, chatPlace } from "@/lib/class-chat";
import { COMMUNITY_PER_MINUTE, communityLocked, communityPlace, notifyAnnouncement } from "@/lib/community";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/session";

export async function sendToClass(user: CurrentUser, place: NonNullable<Awaited<ReturnType<typeof chatPlace>>>, classId: string, body: string, replyToId?: string | null, fileId?: string): Promise<ChatResult> {
  const p = { user, ...place };
  const text = typeof body === "string" ? body.trim() : "";
  if (!text) return { error: "Write a message first." };
  if (text.length > CHAT_MAX) return { error: `Keep your message under ${CHAT_MAX.toLocaleString("en")} characters.` };
  if (!p.staff) {
    const cls = await prisma.courseClass.findUnique({ where: { id: classId }, select: { chatLocked: true } });
    if (cls?.chatLocked) return { error: "Only the class staff can write here just now." };
  }
  const recent = await prisma.classChatMessage.count({ where: { classId, authorId: p.user.id, createdAt: { gte: new Date(Date.now() - 60_000) } } });
  if (recent >= CHAT_PER_MINUTE) return { error: "You are sending messages very fast. Please wait a moment." };
  // A reply must answer a message in this same room.
  const reply = replyToId ? await prisma.classChatMessage.findFirst({ where: { id: replyToId, classId, hiddenAt: null }, select: { id: true } }) : null;
  await prisma.classChatMessage.create({ data: { classId, authorId: p.user.id, body: text, replyToId: reply?.id ?? null, fileId } });
  // Everyone in the class receives it: a notification, and the count on Messages in the menu.
  await announceChat(classId, p.user.id, p.user.name, text);
  return { ok: true };
}

export async function sendToCommunity(user: CurrentUser, place: ReturnType<typeof communityPlace>, body: string, replyToId?: string | null, announce?: boolean, fileId?: string): Promise<ChatResult> {
  const p = { user, ...place };
  const text = typeof body === "string" ? body.trim() : "";
  if (!text) return { error: "Write a message first." };
  if (text.length > CHAT_MAX) return { error: `Keep your message under ${CHAT_MAX.toLocaleString("en")} characters.` };
  const asAnnouncement = announce === true;
  if (asAnnouncement && !p.announce) return { error: "Only the TIME office can post announcements." };
  if (!p.staff && (await communityLocked())) return { error: "Only staff can write here just now." };
  const limit = p.staff ? CHAT_PER_MINUTE : COMMUNITY_PER_MINUTE;
  const recent = await prisma.communityMessage.count({ where: { authorId: p.user.id, createdAt: { gte: new Date(Date.now() - 60_000) } } });
  if (recent >= limit) return { error: "You are sending messages very fast. Please wait a moment." };
  const reply = replyToId && !asAnnouncement ? await prisma.communityMessage.findFirst({ where: { id: replyToId, hiddenAt: null }, select: { id: true } }) : null;
  const now = new Date();
  const msg = await prisma.$transaction(async (tx) => {
    // The newest announcement is pinned at the top, in place of whatever was pinned before.
    if (asAnnouncement) await tx.communityMessage.updateMany({ where: { pinnedAt: { not: null } }, data: { pinnedAt: null } });
    return tx.communityMessage.create({ data: { authorId: p.user.id, body: text, replyToId: reply?.id ?? null, fileId, announcement: asAnnouncement, pinnedAt: asAnnouncement ? now : null } });
  });
  if (asAnnouncement) {
    const reached = await notifyAnnouncement(p.user.id, p.user.name, text);
    await audit({ actor: p.user, action: "community.announced", summary: `${p.user.name} posted an announcement in the TIME Community, sent to ${reached} people`, entityType: "community_message", entityId: msg.id });
  }
  return { ok: true };
}
