import { prisma } from "@/lib/db";
import { chatUnread, myRoomIds, roomHref } from "@/lib/class-chat";
import { conversationName } from "@/lib/message-rules";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const count = (n: number) => (n === 1 ? "1 new message" : `${n} new messages`);

// What the TIME app shows when it is told of a new message: which chat, not the words. Nothing once it is read.
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ news: null }, { status: 401 });
  const ask = new URL(req.url).searchParams, id = ask.get("id") ?? "";
  const answer = (news: { title: string; text: string; href: string } | null) => Response.json({ news }, { headers: { "Cache-Control": "no-store" } });
  if (!(await prisma.user.count({ where: { id: user.id, pushMessages: true } }))) return answer(null);
  if (ask.get("type") === "room") {
    if (!(await myRoomIds(user)).includes(id)) return answer(null);
    const unread = (await chatUnread(user.id, [id])).get(id) ?? 0;
    const cls = unread && (await prisma.courseClass.findUnique({ where: { id }, select: { course: { select: { title: true } } } }));
    return answer(cls ? { title: `${cls.course.title} class chat`, text: count(unread), href: roomHref(id) } : null);
  }
  const mine = await prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId: id, userId: user.id } }, include: { conversation: { include: { members: { include: { user: { select: { name: true } } } } } } } });
  if (!mine?.unread) return answer(null);
  const { title, members } = mine.conversation;
  return answer({ title: conversationName(title, members.filter((m) => m.userId !== user.id).map((m) => m.user.name), members.length), text: count(mine.unread), href: `/messages/${id}` });
}
