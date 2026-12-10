"use server";

import { audit } from "@/lib/audit";
import type { ChatResult } from "@/lib/chat-items";
import { CHAT_MAX, CHAT_PER_MINUTE } from "@/lib/chat-text";
import { COMMUNITY_PER_MINUTE, communityLocked, communityPlace, notifyAnnouncement, setCommunityLocked } from "@/lib/community";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

async function member() {
  const user = await getCurrentUser();
  return user ? { user, ...communityPlace(user) } : null;
}

export async function sendCommunityAction(body: string, replyToId?: string | null, announce?: boolean): Promise<ChatResult> {
  const p = await member();
  if (!p) return { error: "Sign in to write in the Community." };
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
    return tx.communityMessage.create({ data: { authorId: p.user.id, body: text, replyToId: reply?.id ?? null, announcement: asAnnouncement, pinnedAt: asAnnouncement ? now : null } });
  });
  if (asAnnouncement) {
    const reached = await notifyAnnouncement(p.user.id, p.user.name, text);
    await audit({ actor: p.user, action: "community.announced", summary: `${p.user.name} posted an announcement in the TIME Community, sent to ${reached} people`, entityType: "community_message", entityId: msg.id });
  }
  return { ok: true };
}

// The author can remove their own message; the TIME office can remove any.
export async function removeCommunityAction(messageId: string): Promise<ChatResult> {
  const p = await member();
  if (!p) return { error: "Sign in first." };
  const msg = await prisma.communityMessage.findFirst({ where: { id: String(messageId), hiddenAt: null }, include: { author: { select: { name: true } } } });
  if (!msg) return { error: "That message is no longer there." };
  const own = msg.authorId === p.user.id;
  if (!own && !p.moderate) return { error: "Only the TIME office can remove other people's messages." };
  await prisma.communityMessage.update({ where: { id: msg.id }, data: { hiddenAt: new Date(), pinnedAt: null } });
  if (!own) await audit({ actor: p.user, action: "community.removed", summary: `${p.user.name} removed a Community message by ${msg.author?.name ?? "a removed account"}`, entityType: "community_message", entityId: msg.id, meta: { body: msg.body } });
  return { ok: true };
}

export async function pinCommunityAction(messageId: string, pin: boolean): Promise<ChatResult> {
  const p = await member();
  if (!p?.moderate) return { error: "Only the TIME office can pin messages." };
  const msg = await prisma.communityMessage.findFirst({ where: { id: String(messageId), hiddenAt: null } });
  if (!msg) return { error: "That message is no longer there." };
  await prisma.$transaction([
    prisma.communityMessage.updateMany({ where: { pinnedAt: { not: null } }, data: { pinnedAt: null } }),
    ...(pin ? [prisma.communityMessage.update({ where: { id: msg.id }, data: { pinnedAt: new Date() } })] : []),
  ]);
  return { ok: true };
}

export async function lockCommunityAction(locked: boolean): Promise<ChatResult> {
  const p = await member();
  if (!p?.moderate) return { error: "Only the TIME office can change who may write." };
  await setCommunityLocked(Boolean(locked));
  await audit({ actor: p.user, action: locked ? "community.locked" : "community.unlocked", summary: `${p.user.name} ${locked ? "let only staff write in" : "opened"} the TIME Community chat` });
  return { ok: true };
}
