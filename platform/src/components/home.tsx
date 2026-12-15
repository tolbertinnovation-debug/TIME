import Link from "next/link";
import { Icon } from "@/components/icons";
import { ProgressBar } from "@/components/learning";
import type { studentAgenda, teachingAgenda } from "@/lib/home";
import { dayDistance } from "@/lib/progress";
import { meetingService } from "@/lib/video";

type StudentClass = Awaited<ReturnType<typeof studentAgenda>>[number];
type TeachingClass = Awaited<ReturnType<typeof teachingAgenda>>[number];
type Session = StudentClass["sessions"][number];

// Each home-page class box keeps to the next step and one short line per thing coming up.
// The full lists are on the class page, one tap away.

function SessionLine({ sessions, now, more }: { sessions: Session[]; now: Date; more: string }) {
  const [s] = sessions;
  if (!s) return null;
  const service = s.meetingUrl ? meetingService(s.meetingUrl) : null;
  return (
    <li>
      <Icon name="calendar" size={18} />
      <span className="grow"><span className="muted">Next session:</span> <strong>{s.title}</strong> <span className="small muted">· {dayDistance(s.startsAt, now)}</span>
        {sessions.length > 1 && <> <Link className="small" href={more}>+{sessions.length - 1} more</Link></>}</span>
      {s.meetingUrl && <a className="btn ghost sm" href={s.meetingUrl} target="_blank" rel="noopener noreferrer">Join{service ? ` on ${service}` : ""}</a>}
    </li>
  );
}

function ChatLine({ classId, unread }: { classId: string; unread: number }) {
  return (
    <li>
      <Link className="agenda-chat" href={`/classroom/${classId}`}>
        <Icon name="users" size={18} />
        <span>Class chat</span>
        {unread > 0 && <span className="count">{unread > 99 ? "99+" : unread}<span className="skip"> new</span></span>}
      </Link>
    </li>
  );
}

// A student's classes: the next lesson, then one line each for work due, the next session and the chat.
export function StudentHome({ classes, chat }: { classes: StudentClass[]; chat: Map<string, number> }) {
  const now = new Date();
  return (
    <section className="stack" aria-labelledby="learning-h">
      <h2 id="learning-h">Your learning</h2>
      {classes.map((c) => {
        const page = `/learn/${c.classId}`;
        const [work] = c.toDo;
        const late = work?.dueAt != null && work.dueAt < now;
        return (
          <article className="card stack agenda" key={c.classId}>
            <div className="row between">
              <h3 className="agenda-title"><Link href={c.hasAccess ? page : "/fees"}>{c.title}</Link></h3>
              {c.hasAccess && <strong>{c.progress.percent}%</strong>}
            </div>
            {!c.hasAccess ? (
              <p className="notice info">This class opens when your fees allow it. <Link href="/fees">See your fees</Link>.</p>
            ) : (
              <>
                <ProgressBar progress={c.progress} legend={false} />
                {c.nextLesson ? (
                  <div className="agenda-next">
                    <span><span className="eyebrow">Next lesson</span><br /><strong>{c.nextLesson.title}</strong>{c.nextLesson.minutes ? <span className="muted small"> · {c.nextLesson.minutes} min</span> : null}</span>
                    <Link className="btn" href={`/learn/${c.classId}/${c.nextLesson.id}`}>Continue</Link>
                  </div>
                ) : (
                  <p className="muted small">{c.lessonCount === 0 ? "No lessons yet." : "All lessons done so far."}</p>
                )}
                <ul className="agenda-lines">
                  {work && (
                    <li>
                      <Icon name="pen" size={18} />
                      <span className="grow"><span className="muted">Hand in:</span> <Link href={`/learn/${c.classId}/assess/${work.id}`}>{work.title}</Link>
                        {c.toDo.length > 1 && <> <Link className="small" href={page}>+{c.toDo.length - 1} more</Link></>}</span>
                      {work.dueAt ? <span className={`pill ${late ? "bad" : "wait"}`}>{late ? "Was due" : "Due"} {dayDistance(work.dueAt, now)}</span> : null}
                    </li>
                  )}
                  <SessionLine sessions={c.sessions} now={now} more={page} />
                  <ChatLine classId={c.classId} unread={chat.get(c.classId) ?? 0} />
                </ul>
              </>
            )}
          </article>
        );
      })}
    </section>
  );
}

// A lecturer's or facilitator's classes: work to mark, the next session and the chat.
export function TeachingHome({ classes, marks, chat }: { classes: TeachingClass[]; marks: boolean; chat: Map<string, number> }) {
  const now = new Date();
  return (
    <section className="stack" aria-labelledby="teaching-h">
      <h2 id="teaching-h">Your classes</h2>
      {classes.map((c) => (
        <article className="card stack agenda" key={c.classId}>
          <div className="row between">
            <h3 className="agenda-title"><Link href={`/teach/${c.classId}`}>{c.title}</Link></h3>
            <span className="small muted">{c.students} {c.students === 1 ? "student" : "students"}</span>
          </div>
          <p className="small muted" style={{ marginTop: -10 }}>{c.label}</p>
          {marks && c.toMark > 0 && (
            <div className="agenda-next">
              <span><span className="eyebrow">To mark</span><br /><strong>{c.toMark} waiting</strong></span>
              <Link className="btn" href={`/teach/${c.classId}/assessments`}>Mark work</Link>
            </div>
          )}
          <ul className="agenda-lines">
            {c.sessions.length > 0
              ? <SessionLine sessions={c.sessions} now={now} more={`/teach/${c.classId}/sessions`} />
              : <li><Icon name="calendar" size={18} /><span className="grow muted">No sessions soon.</span><Link className="btn ghost sm" href={`/teach/${c.classId}/sessions`}>Add a session</Link></li>}
            <ChatLine classId={c.classId} unread={chat.get(c.classId) ?? 0} />
          </ul>
        </article>
      ))}
    </section>
  );
}
