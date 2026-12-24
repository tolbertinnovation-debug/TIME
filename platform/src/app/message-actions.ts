"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { back, firstProblem } from "@/lib/action-helpers";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { STUDENT_RECIPIENT_MAX } from "@/lib/people-rules";
import { GROUP_MAX, MESSAGE_MAX, SEPARATE_MAX, STUDENT_PER_HOUR, isStaff } from "@/lib/message-rules";
import type { ChatResult } from "@/lib/chat-items";
import { editInConversation } from "@/lib/message-edit";
import { directConversation, groupConversation, postMessage, postToEach, resolveRecipients, sendChat } from "@/lib/messages";
import { getCurrentUser, requireUser } from "@/lib/session";

const bodySchema = z.string().trim().min(1, "Write your message.").max(MESSAGE_MAX, `Keep your message under ${MESSAGE_MAX.toLocaleString("en")} characters.`);
const strings = (form: FormData, key: string) => form.getAll(key).filter((v): v is string => typeof v === "string" && v !== "");

async function tooMany(userId: string) {
  const since = new Date(Date.now() - 60 * 60 * 1000);
  return (await prisma.conversationMessage.count({ where: { authorId: userId, createdAt: { gte: since } } })) >= STUDENT_PER_HOUR;
}

export async function sendMessageAction(form: FormData) {
  const user = await requireUser();
  const to = strings(form, "to");
  const groups = strings(form, "group");
  const body = bodySchema.safeParse(form.get("body") ?? "");
  // On a problem the form comes back with what was written, so nothing is lost.
  const keep: Record<string, string> = {};
  const draft = String(form.get("body") ?? "");
  if (draft.length <= 1500) keep.body = draft;
  if (to.length === 1) keep.to = to[0];
  if (!body.success) back("/messages/new", "error", firstProblem(body.error), keep);
  if (!to.length && !groups.length) back("/messages/new", "error", "Choose who to send it to.", keep);
  if (!isStaff(user.role) && (await tooMany(user.id))) back("/messages/new", "error", "You have sent a lot of messages in the last hour. Please wait a little.", keep);

  const recipients = await resolveRecipients(user, to, groups);
  if (!recipients) back("/messages/new", "error", "You cannot write to one of the people you chose.", keep);
  if (!recipients.length) back("/messages/new", "error", "There is nobody in the group you chose yet.", keep);
  // A student reaches a handful of people at a time, so the platform cannot be used to spam other students.
  if (!isStaff(user.role) && recipients.length > STUDENT_RECIPIENT_MAX) back("/messages/new", "error", `You can write to up to ${STUDENT_RECIPIENT_MAX} people at once.`, keep);

  // One person: their private conversation with the sender.
  if (recipients.length === 1) {
    const id = await directConversation(user.id, recipients[0]);
    await postMessage(id, user.id, body.data);
    revalidatePath("/", "layout");
    redirect(`/messages/${id}#latest`);
  }

  if (form.get("mode") === "group") {
    if (!isStaff(user.role)) {
      // Nobody is put in a group with a student who blocked them, or whom they blocked.
      const everyone = [user.id, ...recipients];
      const blocked = await prisma.userBlock.count({ where: { blockerId: { in: everyone }, blockedId: { in: everyone } } });
      if (blocked) back("/messages/new", "error", "Some of the people you chose cannot be in a group together. Write to them separately.", keep);
    }
    if (recipients.length + 1 > GROUP_MAX) back("/messages/new", "error", `A group conversation can have up to ${GROUP_MAX} people. Choose "Separate messages" to reach more.`, keep);
    const title = z.string().trim().max(80).safeParse(form.get("title") ?? "");
    const name = title.success && title.data ? title.data : `Group started by ${user.name}`;
    const id = await groupConversation(name, [user.id, ...recipients]);
    await postMessage(id, user.id, body.data);
    await audit({ actor: user, action: "messages.group_started", summary: `${user.name} started a group conversation "${name}" with ${recipients.length} people`, entityType: "conversation", entityId: id });
    revalidatePath("/", "layout");
    redirect(`/messages/${id}#latest`);
  }

  // Separate messages: each person gets it in their private conversation and replies privately.
  if (recipients.length > SEPARATE_MAX) back("/messages/new", "error", `You can send to up to ${SEPARATE_MAX} people at once.`, keep);
  await postToEach(user.id, recipients, body.data);
  await audit({ actor: user, action: "messages.sent_many", summary: `${user.name} sent a message to ${recipients.length} people` });
  revalidatePath("/", "layout");
  back("/messages", "ok", `Sent to ${recipients.length} people. Each reply comes back to you privately.`);
}

// A reply sent without scripts; with them, the chat sends through /api/messages.
export async function replyAction(form: FormData) {
  const user = await requireUser();
  const conversationId = String(form.get("conversationId") ?? "");
  const toUserId = String(form.get("toUserId") ?? "");
  const sent = await sendChat(user, { conversationId: conversationId || undefined, toUserId: toUserId || undefined }, String(form.get("body") ?? ""));
  if (!sent.ok) back(conversationId ? `/messages/${conversationId}` : "/messages", "error", sent.error);
  revalidatePath("/", "layout");
  redirect(`/messages/${sent.conversationId}#latest`);
}

export async function editMessageAction(messageId: string, body: string): Promise<ChatResult> {
  const user = await getCurrentUser();
  return user ? editInConversation(user.id, messageId, body) : { error: "Sign in first." };
}
