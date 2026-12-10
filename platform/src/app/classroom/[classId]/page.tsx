import Link from "next/link";
import { notFound } from "next/navigation";
import { ClassChat } from "@/components/class-chat";
import { Icon } from "@/components/icons";
import { TeachNav } from "@/components/learning";
import { classLabel } from "@/lib/academics";
import { chatItems, chatPlace, markChatRead } from "@/lib/class-chat";
import { prisma } from "@/lib/db";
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
      staff: { where: { user: { status: "ACTIVE" } }, include: { user: { select: { id: true, name: true } } }, orderBy: { role: "asc" } },
      enrolments: { where: { status: "ACTIVE", user: { status: "ACTIVE" } }, include: { user: { select: { id: true, name: true } } }, orderBy: { user: { name: "asc" } } },
    },
  });
  if (!cls) notFound();
  const [messages] = await Promise.all([chatItems(classId), markChatRead(classId, user.id)]);
  const people = cls.staff.length + cls.enrolments.length;
  return (
    <div className="stack">
      <p className="small"><Link href={place.staff ? `/teach/${classId}` : `/learn/${classId}`}>{cls.course.title}</Link></p>
      <header className="hero hero-compact room-hero">
        <div className="hero-text">
          <p className="hero-date"><Icon name="chat" size={16} />Class chat</p>
          <h1>{cls.course.title}</h1>
          <p>{classLabel(cls)}</p>
        </div>
      </header>
      {place.staff && <TeachNav classId={classId} access={place.staff} />}
      <div className="room-layout">
        <ClassChat classId={classId} me={user.id} staff={Boolean(place.staff)} moderate={place.moderate} initial={messages} initialLocked={cls.chatLocked} serverNow={new Date().toISOString()} />
        <aside className="card room-people" aria-labelledby="people-h">
          <details open>
            <summary><h2 id="people-h">In this class <span className="muted">({people})</span></h2></summary>
            {cls.staff.length > 0 && <>
              <h3>Teaching</h3>
              <ul>{cls.staff.map((s) => <li key={s.userId}><span className="room-dot staff" aria-hidden="true" />{s.user.name} <span className="muted small">· {s.role === "LECTURER" ? "Lecturer" : "Facilitator"}</span></li>)}</ul>
            </>}
            <h3>Students</h3>
            <ul>{cls.enrolments.map((e) => <li key={e.userId}><span className="room-dot" aria-hidden="true" />{e.user.name}{e.userId === user.id ? <span className="muted small"> (you)</span> : null}</li>)}</ul>
            {cls.enrolments.length === 0 && <p className="muted small">No students yet.</p>}
          </details>
          <p className="small muted">For a private word, use <Link href="/messages/new">Messages</Link>. For questions that others may also have, the <Link href={`/discussion/${classId}`}>class discussion</Link> keeps answers easy to find.</p>
        </aside>
      </div>
    </div>
  );
}
