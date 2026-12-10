import Link from "next/link";
import { Icon } from "@/components/icons";
import { Notices } from "@/components/notice";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { conversationName } from "@/lib/message-rules";
import { requireUser } from "@/lib/session";
import { myRooms } from "@/lib/class-chat";
import { communityUnread } from "@/lib/community";
import { Avatar } from "@/components/avatar";
import { photoUrl } from "@/lib/people-rules";

export const metadata = { title: "Messages" };

// "13:21" for today, "9 Dec" for an earlier day, in Liberia time.
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Monrovia" });
const SHORT_DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Monrovia" });
const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Monrovia" });
const when = (d: Date) => (DAY.format(d) === DAY.format(new Date()) ? TIME.format(d) : SHORT_DAY.format(d));

export default async function Messages({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const [rooms, community, lastCommunity] = await Promise.all([
    myRooms(user),
    communityUnread(user.id),
    prisma.communityMessage.findFirst({ where: { hiddenAt: null }, orderBy: { createdAt: "desc" }, include: { author: { select: { id: true, name: true } } } }),
  ]);
  const rows = await prisma.conversationMember.findMany({
    where: { userId: user.id, conversation: { messages: { some: {} } } },
    orderBy: { conversation: { lastAt: "desc" } },
    take: 100,
    include: {
      conversation: {
        include: {
          _count: { select: { members: true } },
          members: { where: { userId: { not: user.id } }, take: 3, include: { user: { select: { id: true, name: true, photoAt: true } } } },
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
          <div className="row">
            <Link className="btn ghost" href="/people"><Icon name="search" size={18} />Find people</Link>
            <Link className="btn" href="/messages/new"><Icon name="plus" size={18} />New message</Link>
          </div>
        </div>
        <p className="muted">The TIME Community, your class chats and your private conversations. Only the people in a private conversation can read it.</p>
        <Notices params={await searchParams} />
      </div>
      <section className="stack" aria-labelledby="rooms-h">
        <h2 id="rooms-h">Group chats</h2>
        <ul className="inbox" aria-label="Group chats">
          <li className={community ? "unread" : undefined}>
            <Link href="/community">
              <span className="avatar group community" aria-hidden="true"><Icon name="globe" size={18} /></span>
              <span className="inbox-text">
                <span className="inbox-top"><strong>TIME Community</strong>{lastCommunity && <time className="small muted" dateTime={lastCommunity.createdAt.toISOString()} title={formatDateTime(lastCommunity.createdAt)}>{when(lastCommunity.createdAt)}</time>}</span>
                <span className="inbox-last small">{lastCommunity ? `${lastCommunity.announcement ? "Announcement · " : ""}${lastCommunity.authorId === user.id ? "You" : lastCommunity.author?.name.split(" ")[0] ?? "Removed account"}: ${lastCommunity.body.replace(/\s+/g, " ").slice(0, 140)}` : "Everyone at TIME · No messages yet"}</span>
              </span>
              {community > 0 && <span className="count">{community > 99 ? "99+" : community}<span className="skip"> new</span></span>}
            </Link>
          </li>
        </ul>
      </section>
      {rooms.length > 0 && (
        <section className="stack" aria-labelledby="class-rooms-h">
          <h2 id="class-rooms-h">Class chats</h2>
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
      <h2>Private conversations</h2>
      {rows.length === 0 ? (
        <div className="card empty stack">
          <Icon name="chat" size={36} />
          <p><strong>No private conversations yet.</strong></p>
          <p className="muted">{user.role === "STUDENT" ? "Write to a classmate, a student from another school, your lecturer or the TIME office." : "Start a conversation with a student, a class or other staff."}</p>
          <div><Link className="btn" href="/messages/new">Write a message</Link></div>
        </div>
      ) : (
        <ul className="inbox" aria-label="Conversations">
          {rows.map(({ conversation: c, unread }) => {
            const others = c.members.map((m) => m.user.name);
            const first = c.members[0]?.user;
            const name = conversationName(c.title, others, c._count.members);
            const last = c.messages[0];
            const who = last?.author?.id === user.id ? "You" : last?.author?.name.split(" ")[0] ?? "Removed account";
            return (
              <li key={c.id} className={unread ? "unread" : undefined}>
                <Link href={`/messages/${c.id}#latest`}>
                  {c.title || !first ? <span className="avatar group" aria-hidden="true"><Icon name="users" size={18} /></span> : <Avatar name={first.name} photo={photoUrl(first.id, first.photoAt)} className="avatar" />}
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
