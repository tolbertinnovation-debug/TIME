import Link from "next/link";
import { Icon } from "@/components/icons";
import { Notices } from "@/components/notice";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { conversationName } from "@/lib/message-rules";
import { requireUser } from "@/lib/session";
import { myRooms } from "@/lib/class-chat";

export const metadata = { title: "Messages" };

// "13:21" for today, "9 Dec" for an earlier day, in Liberia time.
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Monrovia" });
const SHORT_DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Monrovia" });
const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Monrovia" });
const when = (d: Date) => (DAY.format(d) === DAY.format(new Date()) ? TIME.format(d) : SHORT_DAY.format(d));

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export default async function Messages({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const rooms = await myRooms(user);
  const rows = await prisma.conversationMember.findMany({
    where: { userId: user.id, conversation: { messages: { some: {} } } },
    orderBy: { conversation: { lastAt: "desc" } },
    take: 100,
    include: {
      conversation: {
        include: {
          _count: { select: { members: true } },
          members: { where: { userId: { not: user.id } }, take: 3, include: { user: { select: { name: true } } } },
          messages: { orderBy: { createdAt: "desc" }, take: 1, include: { author: { select: { id: true, name: true } } } },
        },
      },
    },
  });
  return (
    <div className="stack lg" style={{ maxWidth: 820 }}>
      <div className="stack">
        <div className="row between">
          <h1>Messages</h1>
          <Link className="btn" href="/messages/new"><Icon name="plus" size={18} />New message</Link>
        </div>
        <p className="muted">Your class chats and private conversations. Only the people in a conversation can read it.</p>
        <Notices params={await searchParams} />
      </div>
      {rooms.length > 0 && (
        <section className="stack" aria-labelledby="rooms-h">
          <h2 id="rooms-h">Class chats</h2>
          <ul className="inbox" aria-label="Class chats">
            {rooms.map((r) => (
              <li key={r.classId} className={r.unread ? "unread" : undefined}>
                <Link href={`/classroom/${r.classId}`}>
                  <span className="avatar group" aria-hidden="true"><Icon name="users" size={18} /></span>
                  <span className="inbox-text">
                    <span className="inbox-top"><strong>{r.title} class chat</strong>{r.last && <time className="small muted" dateTime={r.last.at.toISOString()} title={formatDateTime(r.last.at)}>{when(r.last.at)}</time>}</span>
                    <span className="inbox-last small">{r.last ? `${r.last.mine ? "You" : r.last.author.split(" ")[0]}: ${r.last.body.replace(/\s+/g, " ").slice(0, 140)}` : `${r.label} · No messages yet`}</span>
                  </span>
                  {r.unread > 0 && <span className="count">{r.unread > 99 ? "99+" : r.unread}<span className="skip"> new</span></span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {rooms.length > 0 && <h2>Private conversations</h2>}
      {rows.length === 0 ? (
        <div className="card empty stack">
          <Icon name="chat" size={36} />
          <p><strong>{rooms.length ? "No private conversations yet." : "No messages yet."}</strong></p>
          <p className="muted">Start a conversation with a lecturer, a class or the TIME office.</p>
          <div><Link className="btn" href="/messages/new">Write a message</Link></div>
        </div>
      ) : (
        <ul className="inbox" aria-label="Conversations">
          {rows.map(({ conversation: c, unread }) => {
            const others = c.members.map((m) => m.user.name);
            const name = conversationName(c.title, others, c._count.members);
            const last = c.messages[0];
            const who = last?.author?.id === user.id ? "You" : last?.author?.name.split(" ")[0] ?? "Removed account";
            return (
              <li key={c.id} className={unread ? "unread" : undefined}>
                <Link href={`/messages/${c.id}#latest`}>
                  <span className={`avatar ${c.title ? "group" : ""}`} aria-hidden="true">{c.title ? <Icon name="users" size={18} /> : initials(others[0] ?? "?")}</span>
                  <span className="inbox-text">
                    <span className="inbox-top"><strong>{name}</strong>{last && <time className="small muted" dateTime={last.createdAt.toISOString()} title={formatDateTime(last.createdAt)}>{when(last.createdAt)}</time>}</span>
                    <span className="inbox-last small">{last ? `${who}: ${last.body.replace(/\s+/g, " ").slice(0, 140)}` : ""}</span>
                  </span>
                  {unread > 0 && <span className="count">{unread}<span className="skip"> unread</span></span>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
