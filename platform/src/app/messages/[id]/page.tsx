import Link from "next/link";
import { notFound } from "next/navigation";
import { replyAction } from "@/app/message-actions";
import { Icon } from "@/components/icons";
import { LiveThread } from "@/components/messages";
import { Notices } from "@/components/notice";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { conversationName, MESSAGE_MAX } from "@/lib/message-rules";
import { ROLE_LABEL, type Role } from "@/lib/permissions";
import { Avatar } from "@/components/avatar";
import { isBlockedBetween } from "@/lib/people";
import { photoUrl } from "@/lib/people-rules";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Conversation" };

export default async function Conversation({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const { id } = await params;
  const member = await prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId: id, userId: user.id } } });
  if (!member) notFound();
  if (member.unread) await prisma.conversationMember.update({ where: { conversationId_userId: { conversationId: id, userId: user.id } }, data: { unread: 0 } });
  const c = await prisma.conversation.findUniqueOrThrow({
    where: { id },
    include: {
      members: { include: { user: { select: { id: true, name: true, role: true, photoAt: true } } }, orderBy: { user: { name: "asc" } } },
      messages: { orderBy: { createdAt: "desc" }, take: 200, include: { author: { select: { id: true, name: true } } } },
    },
  });
  const others = c.members.filter((m) => m.userId !== user.id).map((m) => m.user);
  const name = conversationName(c.title, others.map((o) => o.name), c.members.length);
  const messages = [...c.messages].reverse();
  const other = !c.title && others.length === 1 ? others[0] : null;
  const blocked = other && c.directKey ? await isBlockedBetween(user.id, other.id) : false;
  return (
    <div className="stack" style={{ maxWidth: 820 }}>
      <p className="small"><Link href="/messages">Messages</Link></p>
      <header className="convo-head">
        {other && <Link href={`/people/${other.id}`} tabIndex={-1} aria-hidden="true"><Avatar name={other.name} photo={photoUrl(other.id, other.photoAt)} size={48} /></Link>}
        <div className="grow">
          <h1>{other ? <Link className="plain-link" href={`/people/${other.id}`}>{name}</Link> : name}</h1>
          <p className="small muted">
            {c.title
              ? `${c.members.length} people`
              : others.map((o) => ROLE_LABEL[o.role as Role]).join(", ")}
          </p>
        </div>
        {c.title && (
          <details className="members">
            <summary>Who is in this conversation</summary>
            <ul>{c.members.map((m) => <li key={m.userId}>{m.user.name} <span className="muted small">· {ROLE_LABEL[m.user.role as Role]}</span></li>)}</ul>
          </details>
        )}
      </header>
      <Notices params={await searchParams} />
      <LiveThread count={messages.length}>
        {messages.length === 0 && <p className="muted">No messages yet.</p>}
        {messages.map((m, i) => {
          const mine = m.authorId === user.id;
          return (
            <article key={m.id} id={i === messages.length - 1 ? "latest" : undefined} className={`bubble ${mine ? "mine" : ""}`}>
              {!mine && <p className="bubble-who">{m.author?.name ?? "A removed account"}</p>}
              <p className="bubble-text">{m.body}</p>
              <p className="bubble-time"><time dateTime={m.createdAt.toISOString()}>{formatDateTime(m.createdAt)}</time></p>
            </article>
          );
        })}
      </LiveThread>
      {blocked ? <p className="notice info" role="status">You cannot write in this conversation any more because one of you blocked the other.</p> : <form className="composer" action={replyAction}>
        <input type="hidden" name="conversationId" value={id} />
        <label className="skip" htmlFor="reply">Your message</label>
        <textarea id="reply" name="body" required maxLength={MESSAGE_MAX} rows={2} placeholder="Write a message" />
        <button className="btn" type="submit"><Icon name="send" size={18} />Send</button>
      </form>}
    </div>
  );
}
