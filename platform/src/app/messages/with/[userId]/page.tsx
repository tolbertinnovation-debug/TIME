import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { Chat } from "@/components/chat";
import { ChatHead } from "@/components/chat-head";
import { Online } from "@/components/online";
import { prisma } from "@/lib/db";
import { directKey, MESSAGE_MAX } from "@/lib/message-rules";
import { writableAmong } from "@/lib/messages";
import { isBlockedBetween } from "@/lib/people";
import { photoUrl } from "@/lib/people-rules";
import { ROLE_LABEL, type Role } from "@/lib/permissions";
import { presenceFor } from "@/lib/presence";
import { AWAY } from "@/lib/presence-rules";
import { requireUser } from "@/lib/session";

export const metadata = { title: "New chat" };

// A chat with someone not written to yet. Nothing is created until the first message is sent.
export default async function ChatWith({ params }: { params: Promise<{ userId: string }> }) {
  const user = await requireUser();
  const { userId } = await params;
  const existing = await prisma.conversation.findUnique({ where: { directKey: directKey(user.id, userId) }, select: { id: true, messages: { take: 1, select: { id: true } } } });
  if (existing?.messages.length) redirect(`/messages/${existing.id}#latest`);
  if (!(await writableAmong(user, [userId])).has(userId) || (await isBlockedBetween(user.id, userId))) notFound();
  const other = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, name: true, role: true, photoAt: true } });
  const here = (await presenceFor([userId])).get(userId) ?? AWAY;
  return (
    <div className="chat-screen">
      <ChatHead
        face={<Link href={`/people/${other.id}`} tabIndex={-1} aria-hidden="true"><Online online={here.online} seen={here.seen}><Avatar name={other.name} photo={photoUrl(other.id, other.photoAt)} size={42} /></Online></Link>}
        title={<Link className="plain-link" href={`/people/${other.id}`}>{other.name}</Link>}
        detail={ROLE_LABEL[other.role as Role]}
        status={here}
      />
      <Chat key={userId} userId={user.id} toUserId={userId} group={false} blocked={false} messages={[]} max={MESSAGE_MAX} />
    </div>
  );
}
