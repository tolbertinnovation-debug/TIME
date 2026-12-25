import Link from "next/link";
import { notFound } from "next/navigation";
import { endChatCallAction, startChatCallAction } from "@/app/call-actions";
import { Avatar } from "@/components/avatar";
import { Chat, type ChatMessage } from "@/components/chat";
import { ChatHead } from "@/components/chat-head";
import { CallBanner, CallButton } from "@/components/room-call";
import { Online } from "@/components/online";
import { Icon } from "@/components/icons";
import { Notices } from "@/components/notice";
import { clock, dayLabel } from "@/lib/chat-format";
import { canStillEdit } from "@/lib/chat-text";
import type { MediaKind } from "@/lib/chat-media";
import { liveCall } from "@/lib/class-call";
import { livekitKeys } from "@/lib/livekit";
import { prisma } from "@/lib/db";
import { conversationName, MESSAGE_MAX } from "@/lib/message-rules";
import { writableAmong } from "@/lib/messages";
import { isBlockedBetween } from "@/lib/people";
import { photoUrl } from "@/lib/people-rules";
import { ROLE_LABEL, type Role } from "@/lib/permissions";
import { presenceFor } from "@/lib/presence";
import { AWAY } from "@/lib/presence-rules";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Conversation" };

export default async function Conversation({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const { id } = await params;
  const member = await prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId: id, userId: user.id } } });
  if (!member) notFound();
  if (member.unread) await prisma.conversationMember.update({ where: { conversationId_userId: { conversationId: id, userId: user.id } }, data: { unread: 0 } });
  // Having opened the chat, its "calling you" notification is read too.
  await prisma.notification.updateMany({ where: { userId: user.id, href: `/messages/${id}`, readAt: null }, data: { readAt: new Date() } });
  const c = await prisma.conversation.findUniqueOrThrow({
    where: { id },
    include: {
      members: { include: { user: { select: { id: true, name: true, role: true, photoAt: true } } }, orderBy: { user: { name: "asc" } } },
      messages: { orderBy: { createdAt: "desc" }, take: 200, include: { author: { select: { id: true, name: true, photoAt: true } }, file: { select: { id: true, kind: true, seconds: true, wave: true } } } },
    },
  });
  const others = c.members.filter((m) => m.userId !== user.id).map((m) => m.user);
  const name = conversationName(c.title, others.map((o) => o.name), c.members.length);
  const other = !c.title && others.length === 1 ? others[0] : null;
  const blocked = other && c.directKey ? await isBlockedBetween(user.id, other.id) : false;
  // Shown only to someone who may still write to them.
  const here = other && !blocked && (await writableAmong(user, [other.id])).has(other.id) ? (await presenceFor([other.id])).get(other.id) ?? AWAY : AWAY;
  const call = blocked ? null : await liveCall({ conversationId: id });
  const messages: ChatMessage[] = [...c.messages].reverse().map((m) => ({
    id: m.id, mine: m.authorId === user.id, authorId: m.authorId, author: m.author?.name ?? "A removed account",
    photo: m.author ? photoUrl(m.author.id, m.author.photoAt) : null, body: m.body, edited: Boolean(m.editedAt), canEdit: m.authorId === user.id && !m.fileId && !blocked && canStillEdit(m.createdAt), file: m.file ? { id: m.file.id, kind: m.file.kind as MediaKind, seconds: m.file.seconds, wave: m.file.wave } : null, day: dayLabel(m.createdAt), time: clock(m.createdAt),
  }));
  return (
    <div className="chat-screen">
      <ChatHead
        face={other
          ? <Link href={`/people/${other.id}`} tabIndex={-1} aria-hidden="true"><Online online={here.online} seen={here.seen}><Avatar name={other.name} photo={photoUrl(other.id, other.photoAt)} size={42} /></Online></Link>
          : <span className="avatar group" aria-hidden="true"><Icon name="users" size={20} /></span>}
        title={other ? <Link className="plain-link" href={`/people/${other.id}`}>{name}</Link> : name}
        detail={c.title ? `${c.members.length} people` : others.map((o) => ROLE_LABEL[o.role as Role]).join(", ")}
        status={here}
      >
        {!blocked && others.length > 0 && <CallButton inside={Boolean(livekitKeys())} initial={call} start={startChatCallAction.bind(null, id)} title={other ? `Call ${other.name}` : "Call this group"} who={other ? "They get a notification, and can join from this chat." : "Everyone in this group gets a notification and can join."} />}
        {c.title && (
          <details className="members">
            <summary>Who is here</summary>
            <ul>{c.members.map((m) => <li key={m.userId}>{m.user.name} <span className="muted small">· {ROLE_LABEL[m.user.role as Role]}</span></li>)}</ul>
          </details>
        )}
      </ChatHead>
      <CallBanner me={user.id} initial={call} mayEnd={Boolean(c.directKey)} end={endChatCallAction.bind(null, id)} />
      <Notices params={await searchParams} />
      <Chat key={id} userId={user.id} conversationId={id} group={!other} blocked={blocked} messages={messages} max={MESSAGE_MAX} />
    </div>
  );
}
