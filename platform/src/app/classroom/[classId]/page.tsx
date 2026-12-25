import Link from "next/link";
import { notFound } from "next/navigation";
import { endCallAction, startCallAction } from "@/app/call-actions";
import { editChatAction, lockChatAction, pinChatAction, removeChatAction, sendChatAction } from "@/app/classroom-actions";
import { Avatar } from "@/components/avatar";
import { ChatHead } from "@/components/chat-head";
import { ChatRoom } from "@/components/class-chat";
import { Online } from "@/components/online";
import { CallBanner, CallButton } from "@/components/room-call";
import { RoomLock } from "@/components/room-lock";
import { RoomInfo } from "@/components/room-info";
import { writableAmong } from "@/lib/messages";
import { presenceFor } from "@/lib/presence";
import { Icon } from "@/components/icons";
import { TeachNav } from "@/components/learning";
import { classLabel } from "@/lib/academics";
import { chatItems, chatPlace, markChatRead } from "@/lib/class-chat";
import { liveCall } from "@/lib/class-call";
import { livekitKeys } from "@/lib/livekit";
import { prisma } from "@/lib/db";
import { photoUrl } from "@/lib/people-rules";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Class chat" };

export default async function Classroom({ params }: { params: Promise<{ classId: string }> }) {
  const user = await requireUser();
  const { classId } = await params;
  const place = await chatPlace(user, classId);
  if (!place) notFound();
  const cls = await prisma.courseClass.findUnique({
    where: { id: classId },
    include: {
      course: true,
      intake: true,
      staff: { where: { user: { status: "ACTIVE" } }, include: { user: { select: { id: true, name: true, photoAt: true } } }, orderBy: { role: "asc" } },
      enrolments: { where: { status: "ACTIVE", user: { status: "ACTIVE" } }, include: { user: { select: { id: true, name: true, photoAt: true } } }, orderBy: { user: { name: "asc" } } },
    },
  });
  if (!cls) notFound();
  const [messages, call] = await Promise.all([chatItems(classId, user.id), liveCall({ classId }), markChatRead(classId, user.id)]);
  const people = cls.staff.length + cls.enrolments.length;
  const everyone = [...cls.staff.map((s) => s.userId), ...cls.enrolments.map((e) => e.userId)];
  // Green dots only for those this person may write to.
  const here = await presenceFor(await writableAmong(user, everyone));
  const active = [...here.values()].filter((p) => p.online).length;
  const face = (id: string, name: string, photoAt: Date | null) => (
    <Online online={here.get(id)?.online} seen={here.get(id)?.seen}><Avatar name={name} photo={photoUrl(id, photoAt)} size={32} /></Online>
  );
  return (
    <div className="chat-screen">
      <ChatHead
        face={<span className="avatar group" aria-hidden="true"><Icon name="users" size={22} /></span>}
        title={`${cls.course.title} class chat`}
        detail={`${people} ${people === 1 ? "person" : "people"}${active ? ` · ${active} active now` : ""}`}
      >
        {place.staff && <CallButton inside={Boolean(livekitKeys())} initial={call} start={startCallAction.bind(null, classId)} title="Call the class" who="Everyone in this class is told and can join." />}
        <RoomInfo>
          {place.moderate && <RoomLock initial={cls.chatLocked} lock={lockChatAction.bind(null, classId)} />}
          <p className="small muted">{classLabel(cls)}</p>
          <p className="small"><Link href={place.staff ? `/teach/${classId}` : `/learn/${classId}`}>Go to {cls.course.title}</Link></p>
          {place.staff && <TeachNav classId={classId} access={place.staff} />}
          <section className="room-people" aria-labelledby="people-h">
            <h2 id="people-h">In this class <span className="muted">({people})</span></h2>
            {cls.staff.length > 0 && <>
              <h3>Teaching</h3>
              <ul>{cls.staff.map((s) => <li key={s.userId}><Link className="room-person" href={`/people/${s.userId}`}>{face(s.userId, s.user.name, s.user.photoAt)}<span>{s.user.name} <span className="muted small">· {s.role === "LECTURER" ? "Lecturer" : "Facilitator"}</span></span></Link></li>)}</ul>
            </>}
            <h3>Students</h3>
            <ul>{cls.enrolments.map((e) => <li key={e.userId}><Link className="room-person" href={`/people/${e.userId}`}>{face(e.userId, e.user.name, e.user.photoAt)}<span>{e.user.name}{e.userId === user.id ? <span className="muted small"> (you)</span> : null}</span></Link></li>)}</ul>
            {cls.enrolments.length === 0 && <p className="muted small">No students yet.</p>}
          </section>
          <p className="small muted">For a private word, use <Link href="/messages">Messages</Link>. For questions that others may also have, the <Link href={`/discussion/${classId}`}>class discussion</Link> keeps answers easy to find.</p>
          <p className="small muted">TIME&apos;s administrators can also open this chat, to help and to keep it safe.</p>
        </RoomInfo>
      </ChatHead>
      <CallBanner me={user.id} initial={call} mayEnd={Boolean(place.staff)} end={endCallAction.bind(null, classId)} />
      <ChatRoom
        feed={`/api/classroom/${classId}`} me={user.id} staff={Boolean(place.staff)} moderate={place.moderate}
        initial={messages} initialLocked={cls.chatLocked} serverNow={new Date().toISOString()}
        text={{ audience: "the class", moderator: "the lecturer", welcome: "Welcome to the class chat.", welcomeText: "Say hello, ask about the course or share something useful with your class." }}
        send={sendChatAction.bind(null, classId)} edit={editChatAction.bind(null, classId)} remove={removeChatAction.bind(null, classId)} pin={pinChatAction.bind(null, classId)} lock={lockChatAction.bind(null, classId)}
      />
    </div>
  );
}
