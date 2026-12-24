// Correcting a message after it was sent: only its author, only words, and only for a short while.
import type { ChatResult } from "@/lib/chat-items";
import { canStillEdit, CHAT_MAX, EDIT_MINUTES } from "@/lib/chat-text";
import { COMMUNITY_HREF } from "@/lib/community";
import { prisma } from "@/lib/db";
import { MESSAGE_MAX } from "@/lib/message-rules";
import { isBlockedBetween } from "@/lib/people";

type Found = { authorId: string | null; createdAt: Date; fileId: string | null } | null;

function check(userId: string, msg: Found, body: unknown, max: number): { text: string } | { error: string } {
  const text = typeof body === "string" ? body.trim() : "";
  if (!msg) return { error: "That message is no longer there." };
  if (msg.authorId !== userId) return { error: "You can only edit your own messages." };
  if (msg.fileId) return { error: "Photos and voice notes cannot be edited." };
  if (!canStillEdit(msg.createdAt)) return { error: `A message can be edited for ${EDIT_MINUTES} minutes after it is sent.` };
  if (!text) return { error: "Write a message first." };
  if (text.length > max) return { error: `Keep your message under ${max.toLocaleString("en")} characters.` };
  return { text };
}

export async function editInClass(userId: string, classId: string, messageId: string, body: unknown): Promise<ChatResult> {
  const msg = await prisma.classChatMessage.findFirst({ where: { id: String(messageId), classId, hiddenAt: null } });
  const ok = check(userId, msg, body, CHAT_MAX);
  if ("error" in ok) return ok;
  if (ok.text !== msg!.body) await prisma.classChatMessage.update({ where: { id: msg!.id }, data: { body: ok.text, editedAt: new Date() } });
  return { ok: true };
}

export async function editInCommunity(userId: string, messageId: string, body: unknown): Promise<ChatResult> {
  const msg = await prisma.communityMessage.findFirst({ where: { id: String(messageId), hiddenAt: null } });
  const ok = check(userId, msg, body, CHAT_MAX);
  if ("error" in ok) return ok;
  if (ok.text === msg!.body) return { ok: true };
  await prisma.communityMessage.update({ where: { id: msg!.id }, data: { body: ok.text, editedAt: new Date() } });
  // Everyone was sent the announcement's words: correct those too.
  if (msg!.announcement) {
    await prisma.notification.updateMany({
      where: { href: COMMUNITY_HREF, title: { startsWith: "Announcement from " }, body: msg!.body.slice(0, 500), createdAt: { gte: msg!.createdAt } },
      data: { body: ok.text.slice(0, 500) },
    });
  }
  return { ok: true };
}

export async function editInConversation(userId: string, messageId: string, body: unknown): Promise<ChatResult> {
  const msg = await prisma.conversationMessage.findFirst({
    where: { id: String(messageId), conversation: { members: { some: { userId } } } },
    include: { conversation: { select: { directKey: true, members: { select: { userId: true } } } } },
  });
  const ok = check(userId, msg, body, MESSAGE_MAX);
  if ("error" in ok) return ok;
  const other = msg!.conversation.directKey ? msg!.conversation.members.find((m) => m.userId !== userId)?.userId : undefined;
  if (other && (await isBlockedBetween(userId, other))) return { error: "You can no longer write to this person." };
  if (ok.text !== msg!.body) await prisma.conversationMessage.update({ where: { id: msg!.id }, data: { body: ok.text, editedAt: new Date() } });
  return { ok: true };
}
