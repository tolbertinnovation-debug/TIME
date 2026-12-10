"use server";

import { audit } from "@/lib/audit";
import { CHAT_MAX, CHAT_PER_MINUTE } from "@/lib/chat-text";
import { announceChat, chatPlace } from "@/lib/class-chat";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

export type ChatResult = { ok: true } | { error: string };

async function place(classId: unknown) {
  const user = await getCurrentUser();
  if (!user || typeof classId !== "string") return null;
  const where = await chatPlace(user, classId);
  return where ? { user, classId, ...where } : null;
}

export async function sendChatAction(classId: string, body: string, replyToId?: string | null): Promise<ChatResult> {
  const p = await place(classId);
  if (!p) return { error: "You are not part of this class chat." };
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
  await prisma.classChatMessage.create({ data: { classId, authorId: p.user.id, body: text, replyToId: reply?.id ?? null } });
  // Everyone in the class receives it: a notification, and the count on Messages in the menu.
  await announceChat(classId, p.user.id, p.user.name, text);
  return { ok: true };
}

// The author can remove their own message; the lecturer can remove any.
export async function removeChatAction(classId: string, messageId: string): Promise<ChatResult> {
  const p = await place(classId);
  if (!p) return { error: "You are not part of this class chat." };
  const msg = await prisma.classChatMessage.findFirst({ where: { id: messageId, classId, hiddenAt: null }, include: { author: { select: { name: true } } } });
  if (!msg) return { error: "That message is no longer there." };
  const own = msg.authorId === p.user.id;
  if (!own && !p.moderate) return { error: "Only the lecturer can remove other people's messages." };
  await prisma.classChatMessage.update({ where: { id: msg.id }, data: { hiddenAt: new Date(), pinnedAt: null } });
  if (!own) await audit({ actor: p.user, action: "class_chat.removed", summary: `${p.user.name} removed a class chat message by ${msg.author?.name ?? "a removed account"}`, entityType: "class_chat_message", entityId: msg.id, meta: { body: msg.body } });
  return { ok: true };
}

// One pinned message per room, shown at the top: the lecturer's choice.
export async function pinChatAction(classId: string, messageId: string, pin: boolean): Promise<ChatResult> {
  const p = await place(classId);
  if (!p?.moderate) return { error: "Only the lecturer can pin messages." };
  const msg = await prisma.classChatMessage.findFirst({ where: { id: messageId, classId, hiddenAt: null } });
  if (!msg) return { error: "That message is no longer there." };
  const now = new Date();
  await prisma.$transaction([
    prisma.classChatMessage.updateMany({ where: { classId, pinnedAt: { not: null } }, data: { pinnedAt: null } }),
    ...(pin ? [prisma.classChatMessage.update({ where: { id: msg.id }, data: { pinnedAt: now } })] : []),
  ]);
  return { ok: true };
}

export async function lockChatAction(classId: string, locked: boolean): Promise<ChatResult> {
  const p = await place(classId);
  if (!p?.moderate) return { error: "Only the lecturer can change who may write." };
  await prisma.courseClass.update({ where: { id: classId }, data: { chatLocked: Boolean(locked) } });
  await audit({ actor: p.user, action: locked ? "class_chat.locked" : "class_chat.unlocked", summary: `${p.user.name} ${locked ? "let only staff write in" : "opened"} a class chat`, entityType: "class", entityId: classId });
  return { ok: true };
}
