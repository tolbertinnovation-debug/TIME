import Link from "next/link";
import { notFound } from "next/navigation";
import { callPersonAction } from "@/app/call-actions";
import { blockAction, reportAction, unblockAction } from "@/app/profile-actions";
import { Avatar } from "@/components/avatar";
import { Icon } from "@/components/icons";
import { Online } from "@/components/online";
import { presenceFor } from "@/lib/presence";
import { AWAY } from "@/lib/presence-rules";
import { Notices } from "@/components/notice";
import { writableAmong } from "@/lib/messages";
import { personLine, profile } from "@/lib/people";
import { canBeBlocked, REPORT_MAX } from "@/lib/people-rules";
import { can } from "@/lib/permissions";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Profile" };

const SINCE = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "Africa/Monrovia" });

export default async function Person({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const { id } = await params;
  const query = await searchParams;
  const p = await profile(user, id);
  if (!p) notFound();
  const me = p.id === user.id;
  const canWrite = !me && (await writableAmong(user, [p.id])).has(p.id);
  const here = canWrite ? (await presenceFor([p.id])).get(p.id) ?? AWAY : AWAY;
  const reportId = typeof query.report === "string" ? query.report.slice(0, 40) : "";
  const canBlock = !me && user.role === "STUDENT" && canBeBlocked(p.role);
  return (
    <div className="stack lg" style={{ maxWidth: 760 }}>
      <p className="small"><Link href="/people">People</Link></p>
      <section className="card profile-card">
        <Online online={here.online} seen={here.seen}><Avatar name={p.name} photo={p.photo} size={112} className="photo-big" /></Online>
        <div className="stack sm profile-text">
          <h1>{p.name}{me && <span className="muted small"> (you)</span>}</h1>
          <p className="muted">{personLine(p)}</p>
          {here.seen && <p className={`small presence-text ${here.online ? "now" : "muted"}`}>{here.seen}</p>}
          <p className="person-tags">
            {p.classmate && !me && <span className="pill ok">Classmate</span>}
            {p.county && <span className="pill plain">{p.county} County</span>}
            <span className="small muted">On TIME Learning since {SINCE.format(p.since)}</span>
          </p>
          <div className="row">
            {canWrite && <Link className="btn" href={`/messages/new?to=${p.id}`}><Icon name="send" size={18} />Send a message</Link>}
            {canWrite && (
              <form className="row" action={callPersonAction}>
                <input type="hidden" name="userId" value={p.id} />
                <button className="btn ghost" type="submit" name="kind" value="VOICE"><Icon name="phone" size={18} />Voice call</button>
                <button className="btn ghost" type="submit" name="kind" value="VIDEO"><Icon name="video" size={18} />Video call</button>
              </form>
            )}
            {can(user.role, "people.control") && <Link className="btn ghost" href={`/admin/users/${p.id}`}><Icon name="shield" size={18} />Manage this person</Link>}
            {me && <Link className="btn ghost" href="/account/settings"><Icon name="pen" size={18} />Edit your profile</Link>}
          </div>
          {!me && p.blockedMe && <p className="small muted">You cannot write to this person.</p>}
        </div>
      </section>
      <Notices params={query} />
      <section className="card stack" aria-labelledby="about-h">
        <h2 id="about-h">About {me ? "you" : p.name.split(" ")[0]}</h2>
        {p.bio ? <p className="profile-bio">{p.bio}</p> : <p className="muted">{me ? "You have not written anything yet. " : "Nothing written yet."}{me && <Link href="/account/settings">Write a few words about yourself</Link>}</p>}
        {p.courses.length > 0 && (
          <>
            <h3>{p.role === "STUDENT" ? "Studies" : "Teaches"}</h3>
            <ul className="tags">{p.courses.map((c) => <li key={c} className={p.sharedCourses.includes(c) ? "shared" : undefined}>{c}{p.sharedCourses.includes(c) && !me ? " · with you" : ""}</li>)}</ul>
          </>
        )}
      </section>
      {!me && (
        <section className="card stack" aria-labelledby="safety-h" id="report">
          <h2 id="safety-h">Safety</h2>
          {canBlock && (p.blockedByMe ? (
            <form action={unblockAction} className="row">
              <input type="hidden" name="userId" value={p.id} />
              <p className="grow">You blocked {p.name}. They cannot write to you, and their chat messages are hidden from you.</p>
              <button className="btn ghost sm" type="submit">Unblock</button>
            </form>
          ) : (
            <form action={blockAction} className="row">
              <input type="hidden" name="userId" value={p.id} />
              <p className="grow small muted">If {p.name} is bothering you, block them. They will not be told, but they can no longer write to you.</p>
              <button className="btn ghost sm" type="submit"><Icon name="block" size={16} />Block</button>
            </form>
          ))}
          <details open={Boolean(reportId)}>
            <summary><Icon name="flag" size={16} /> Report {p.name} to the TIME office</summary>
            <form action={reportAction} className="form">
              <input type="hidden" name="userId" value={p.id} />
              <input type="hidden" name="messageId" value={reportId} />
              {reportId && <p className="small muted">The message you chose will be sent with your report.</p>}
              <div className="field">
                <label htmlFor="reason">What happened?</label>
                <textarea id="reason" name="reason" rows={3} required minLength={5} maxLength={REPORT_MAX} placeholder="For example: rude messages, asking for money, or something that made you feel unsafe." />
              </div>
              <p className="small muted">Only the TIME office sees reports. {p.name} is not told who reported them.</p>
              <div><button className="btn" type="submit">Send report</button></div>
            </form>
          </details>
        </section>
      )}
    </div>
  );
}
