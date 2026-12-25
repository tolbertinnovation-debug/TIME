import Link from "next/link";
import { Icon } from "@/components/icons";
import { Intro } from "@/components/intro";
import { classrooms, latestInClassrooms } from "@/lib/classrooms";
import { formatDateTime } from "@/lib/format";
import { requireCapability } from "@/lib/session";

export const metadata = { title: "Classrooms" };

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

// Every classroom, its materials and what is happening in it, in one place for the system administrator.
export default async function Classrooms({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireCapability("classrooms.view");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const everyClass = params.every === "1";
  const [{ classes, total, pages, page }, latest] = await Promise.all([classrooms({ q, everyClass, page: Number(params.page) }), latestInClassrooms()]);
  const link = (more: Record<string, string>) => `/admin/classrooms?${new URLSearchParams({ ...(q ? { q } : {}), ...(everyClass ? { every: "1" } : {}), ...more })}`;
  return (
    <div className="stack lg">
      <div className="stack">
        <h1>Classrooms</h1>
        <Intro more="You can also step in: post, remove a message, or change a lesson, session or mark as the lecturer would. Those changes are kept in the activity log. Private messages between people are not shown here.">Open any classroom: its chat, lessons, files, sessions, assessments and marks.</Intro>
        <form className="people-search" method="get" role="search">
          <div className="field grow"><label htmlFor="q">Find a classroom</label><input id="q" name="q" type="search" defaultValue={q} maxLength={80} placeholder="Course, intake or lecturer" /></div>
          {everyClass && <input type="hidden" name="every" value="1" />}
          <button className="btn ghost" type="submit">Search</button>
        </form>
        <p className="small muted">{everyClass ? many(total, "class", "classes") : `${many(total, "class", "classes")} in use`}. {everyClass
          ? <Link href={`/admin/classrooms${q ? `?${new URLSearchParams({ q })}` : ""}`}>Show only classes in use</Link>
          : <Link href={`/admin/classrooms?${new URLSearchParams({ ...(q ? { q } : {}), every: "1" })}`}>Show every class, also empty ones</Link>}</p>
      </div>

      {classes.length === 0 && <p className="card">{q ? `No classroom matches “${q}”.` : "No class has students, a lecturer or anything in it yet."}</p>}
      <ul className="room-cards">
        {classes.map((c) => (
          <li className="card stack" key={c.id}>
            <div>
              <div className="row between"><h2>{c.title}</h2>{c.status === "ENDED" && <span className="pill plain">Ended</span>}</div>
              <p className="small muted">{c.label}{c.centre ? ` · ${c.centre}` : ""}</p>
              <p className="small">{c.lecturers.length ? `Lecturer: ${c.lecturers.join(", ")}` : <span className="pill wait">No lecturer yet</span>}</p>
            </div>
            <ul className="room-links" aria-label={`Inside ${c.title}, ${c.label}`}>
              <li><Link href={`/classroom/${c.id}`}><Icon name="chat" size={18} /><strong>Class chat</strong><span>{many(c.messages, "message")}</span></Link></li>
              <li><Link href={`/admin/content/${c.courseId}`}><Icon name="book" size={18} /><strong>Lessons and files</strong><span>{many(c.lessons, "lesson")}{c.drafts ? `, ${many(c.drafts, "draft")}` : ""}{c.files ? `, ${many(c.files, "file")}` : ""}</span></Link></li>
              <li><Link href={`/teach/${c.id}`}><Icon name="users" size={18} /><strong>Students</strong><span>{c.students} enrolled</span></Link></li>
              <li><Link href={`/teach/${c.id}/sessions`}><Icon name="calendar" size={18} /><strong>Sessions</strong><span>{c.sessions} planned or held</span></Link></li>
              <li><Link href={`/teach/${c.id}/assessments`}><Icon name="pen" size={18} /><strong>Assessments</strong><span>{c.assessments} set</span></Link></li>
              <li><Link href={`/teach/${c.id}/gradebook`}><Icon name="chart" size={18} /><strong>Gradebook</strong><span>Marks</span></Link></li>
            </ul>
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <nav className="pager" aria-label="Pages of classrooms">
          {page > 1 ? <Link className="btn ghost sm" href={link({ page: String(page - 1) })}>Back</Link> : <span />}
          <span className="muted small">Page {page} of {pages}</span>
          {page < pages ? <Link className="btn ghost sm" href={link({ page: String(page + 1) })}>Next</Link> : <span />}
        </nav>
      )}

      <section className="stack" aria-labelledby="latest-h">
        <div className="row between"><h2 id="latest-h">Latest in the classrooms</h2><Link className="small" href="/admin/activity">See all activity</Link></div>
        {latest.length === 0 ? <p className="card muted">Nothing has been said or posted in a class yet.</p> : (
          <ul className="card happenings">
            {latest.map((h) => (
              <li key={h.key}><Link href={h.href}>
                <span className="small muted">{h.kind} · {h.place} · {formatDateTime(h.at)}</span>
                <span className="happening-text">{h.who && <strong>{h.who}: </strong>}{h.text}</span>
              </Link></li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
