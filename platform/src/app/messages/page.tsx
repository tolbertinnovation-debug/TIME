import Link from "next/link";
import { Icon } from "@/components/icons";
import { Inbox, type ChatRow, type Person } from "@/components/inbox";
import { Notices } from "@/components/notice";
import { listTime } from "@/lib/chat-format";
import { myRooms } from "@/lib/class-chat";
import { communityUnread } from "@/lib/community";
import { prisma } from "@/lib/db";
import { conversationName, directKey } from "@/lib/message-rules";
import { contactsFor } from "@/lib/messages";
import { photoUrl } from "@/lib/people-rules";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Messages" };

const short = (text: string) => text.replace(/\s+/g, " ").slice(0, 140);

export default async function Messages({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const [rooms, community, lastCommunity, contacts, rows] = await Promise.all([
    myRooms(user),
    communityUnread(user.id),
    prisma.communityMessage.findFirst({ where: { hiddenAt: null }, orderBy: { createdAt: "desc" }, include: { author: { select: { id: true, name: true } } } }),
    contactsFor(user),
    prisma.conversationMember.findMany({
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
    }),
  ]);

  const when = (d: Date | undefined) => ({ time: d ? listTime(d) : "", iso: d?.toISOString() ?? "" });
  // Where each person's chat is: the conversation already shared with them, or a new one.
  const direct = new Map(rows.filter((r) => r.conversation.directKey).map((r) => [r.conversation.directKey!, r.conversationId]));
  const people: Person[] = contacts.map((c) => {
    const id = direct.get(directKey(user.id, c.id));
    return { ...c, href: id ? `/messages/${id}#latest` : `/messages/with/${c.id}` };
  });
  const everyone: ChatRow = {
    key: "community", href: "/community", name: "TIME Community", group: true, unread: community, photo: null, icon: "globe", community: true,
    preview: lastCommunity ? `${lastCommunity.announcement ? "Announcement · " : ""}${lastCommunity.authorId === user.id ? "You" : lastCommunity.author?.name.split(" ")[0] ?? "Removed account"}: ${short(lastCommunity.body)}` : "Everyone at TIME · No messages yet",
    ...when(lastCommunity?.createdAt),
  };
  const byId = new Map(people.map((p) => [p.id, p]));
  const chats: ChatRow[] = [
    everyone,
    ...rooms.map((r): ChatRow => ({
      key: `class-${r.classId}`, href: `/classroom/${r.classId}`, name: `${r.title} class chat`, group: true, unread: r.unread, photo: null, icon: "users",
      preview: r.last ? `${r.last.mine ? "You" : r.last.author.split(" ")[0]}: ${short(r.last.body)}` : `${r.label} · No messages yet`,
      ...when(r.last?.at),
    })),
    ...rows.map(({ conversation: c, unread }): ChatRow => {
      const first = c.members[0]?.user;
      const last = c.messages[0];
      const who = last?.author?.id === user.id ? "You" : last?.author?.name.split(" ")[0] ?? "Removed account";
      return {
        ...(!c.title && c._count.members === 2 && first ? { online: byId.get(first.id)?.online, seen: byId.get(first.id)?.seen } : {}),
        key: c.id, href: `/messages/${c.id}#latest`, unread, group: Boolean(c.title), name: conversationName(c.title, c.members.map((m) => m.user.name), c._count.members),
        photo: first && !c.title ? photoUrl(first.id, first.photoAt) : null, icon: c.title || !first ? "users" : undefined,
        preview: last ? `${who}: ${short(last.body)}` : "",
        ...when(last?.createdAt),
      };
    }),
  ].sort((a, b) => b.iso.localeCompare(a.iso));

  return (
    <div className="stack messages-page" style={{ maxWidth: 720 }}>
      <div className="row between">
        <h1>Messages</h1>
        <Link className="btn sm" href="/messages/new"><Icon name="plus" size={18} />New message</Link>
      </div>
      <Notices params={await searchParams} />
      <Inbox chats={chats} people={people} empty={user.role === "STUDENT" ? "Tap a photo to chat with a classmate, your lecturer or the TIME office." : "Tap a photo to chat with a student or a colleague."} />
    </div>
  );
}
