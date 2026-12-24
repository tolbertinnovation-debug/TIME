"use server";

import { audit } from "@/lib/audit";
import type { ChatResult } from "@/lib/chat-items";
import { communityLocked, communityPlace, setCommunityLocked } from "@/lib/community";
import { editInCommunity } from "@/lib/message-edit";
import { sendToCommunity } from "@/lib/room-send";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

async function member() {
  const user = await getCurrentUser();
  return user ? { user, ...communityPlace(user) } : null;
}

export async function sendCommunityAction(body: string, replyToId?: string | null, announce?: boolean): Promise<ChatResult> {
  const p = await member();
  if (!p) return { error: "Sign in to write in the Community." };
  return sendToCommunity(p.user, p, body, replyToId, announce);
}

export async function editCommunityAction(messageId: string, body: string): Promise<ChatResult> {
  const p = await member();
  if (!p) return { error: "Sign in first." };
  if (!p.staff && (await communityLocked())) return { error: "Only staff can write here just now." };
  return editInCommunity(p.user.id, messageId, body);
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
