import Link from "next/link";
import { notFound } from "next/navigation";
import { removeStaffAction } from "@/app/academic-actions";
import { changeRoleAction, setStatusAction } from "@/app/actions";
import { addPeopleAction, deleteAccountAction } from "@/app/people-control-actions";
import { ClassPicker } from "@/components/class-picker";
import { EnrolmentButtons } from "@/components/enrolment-buttons";
import { Notices } from "@/components/notice";
import { classLabel, ENROLMENT_LABEL, INTAKE_LABEL, MODE_LABEL, TRACK_LABEL } from "@/lib/academics";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { ROLE_LABEL, ROLES } from "@/lib/permissions";
import { contactOf, erasedEmail } from "@/lib/phone";
import { requireCapability } from "@/lib/session";

export const metadata = { title: "Manage a person" };

const PILL = { ACTIVE: "ok", WITHDRAWN: "bad", DEFERRED: "wait", COMPLETED: "" } as const;

// Everything a system administrator can do with one person, on one page.
export default async function ManagePerson({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await requireCapability("people.control");
  const { id } = await params;
  const label = { include: { course: true, intake: true } } as const;
  const p = await prisma.user.findUnique({ where: { id }, include: { enrolments: { include: { class: label }, orderBy: { enrolledAt: "desc" } }, classStaff: { include: { class: label } } } });
  if (!p) notFound();
  const own = p.id === me.id, active = p.status === "ACTIVE", erased = p.email === erasedEmail(p.id);
  const inside = new Set([...p.enrolments.filter((e) => e.status === "ACTIVE" || e.status === "COMPLETED").map((e) => e.classId), ...p.classStaff.map((s) => s.classId)]);
  const classes = active ? (await prisma.courseClass.findMany({ where: { status: { not: "ENDED" } }, include: { course: { include: { program: true } }, intake: true }, orderBy: [{ intake: { startDate: "asc" } }, { course: { sort: "asc" } }, { track: "asc" }] })).filter((c) => !inside.has(c.id)) : [];
  return (
    <div className="stack lg" style={{ maxWidth: 820 }}>
      <div className="stack">
        <p className="small"><Link href="/admin/users">Accounts</Link></p>
        <h1>{p.name}</h1>
        <p className="muted">{[ROLE_LABEL[p.role], erased ? "" : contactOf(p), p.studentNumber].filter(Boolean).join(" · ")} <span className={`pill ${active ? "ok" : "bad"}`}>{erased ? "Deleted" : active ? "Active" : "Suspended"}</span></p>
        <Notices params={await searchParams} />
        <p className="small"><Link href={`/people/${p.id}`}>Profile</Link>{p.studentNumber && <> · <Link href={`/transcript/${p.id}`}>Transcript</Link></>} · <Link href={`/admin/activity?${new URLSearchParams({ q: p.name })}`}>What they have done</Link></p>
      </div>

      <section className="stack" aria-labelledby="classes-h">
        <h2 id="classes-h">Classes</h2>
        {p.enrolments.length + p.classStaff.length === 0 && <p className="card muted">{p.name} is not in any class.</p>}
        <ul className="room-cards">
          {p.classStaff.map((s) => (
            <li className="card stack" key={`t${s.classId}`}>
              <p><strong><Link href={`/admin/classes/${s.classId}`}>{classLabel(s.class)}</Link></strong> <span className="pill plain">{ROLE_LABEL[s.role]}</span></p>
              <form action={removeStaffAction}><input type="hidden" name="classId" value={s.classId} /><input type="hidden" name="userId" value={p.id} /><input type="hidden" name="from" value="person" /><button className="btn danger sm" type="submit" aria-label={`Remove from ${classLabel(s.class)}`}>Remove</button></form>
            </li>
          ))}
          {p.enrolments.map((e) => (
            <li className="card stack" key={e.id}>
              <p><strong><Link href={`/admin/classes/${e.classId}`}>{classLabel(e.class)}</Link></strong> <span className={`pill ${PILL[e.status]}`}>{ENROLMENT_LABEL[e.status]}</span></p>
              <EnrolmentButtons id={e.id} status={e.status} name={`${p.name}, ${classLabel(e.class)}`} from="person" />
            </li>
          ))}
        </ul>
        {classes.length > 0 && (
          <details className="card more-list">
            <summary>Add {p.name} to a class</summary>
            <form className="form" action={addPeopleAction}>
              <input type="hidden" name="ids" value={p.id} /><input type="hidden" name="from" value="person" />
              <div className="field">
                <label htmlFor="as">Add as</label>
                <select id="as" name="as" defaultValue={p.role === "LECTURER" || p.role === "FACILITATOR" ? p.role : "STUDENT"}><option value="STUDENT">Student</option><option value="LECTURER">Lecturer</option><option value="FACILITATOR">Study centre facilitator</option></select>
                <span className="hint">Adding a student account as a lecturer or facilitator also gives them that role. A student is charged the course&apos;s fee, if it has one.</span>
              </div>
              <ClassPicker what="class" classes={classes.map((c) => ({ id: c.id, title: c.course.title, program: c.course.program.title, detail: `${c.intake.name} (${INTAKE_LABEL[c.intake.status].toLowerCase()}) · ${TRACK_LABEL[c.track]} · ${MODE_LABEL[c.mode]}` }))} hint="" />
              <div><button className="btn" type="submit">Add to this class</button></div>
            </form>
          </details>
        )}
      </section>

      {!own && !erased && (
        <section className="card stack" aria-labelledby="account-h">
          <h2 id="account-h">Account</h2>
          <form className="inline-form" action={changeRoleAction}>
            <input type="hidden" name="userId" value={p.id} /><input type="hidden" name="from" value="person" />
            <label htmlFor="role">Role</label>
            <select id="role" name="role" defaultValue={p.role}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
            <button className="btn ghost sm" type="submit">Save role</button>
          </form>
          <div className="row">
            <Link className="btn ghost sm" href={`/admin/users/${p.id}/password`}>New password</Link>
            <form action={setStatusAction}>
              <input type="hidden" name="userId" value={p.id} /><input type="hidden" name="from" value="person" /><input type="hidden" name="status" value={active ? "SUSPENDED" : "ACTIVE"} />
              <button className={`btn sm ${active ? "danger" : ""}`} type="submit">{active ? "Suspend account" : "Restore account"}</button>
            </form>
          </div>
          <p className="small muted">{active ? "Suspending signs them out everywhere at once and stops them signing in, until you restore the account. To stop one class only, use Pause above." : "This account cannot sign in until you restore it."} Joined {formatDate(p.createdAt)}.</p>
          <details>
            <summary>Delete this account</summary>
            <form className="form" action={deleteAccountAction}>
              <input type="hidden" name="userId" value={p.id} />
              <p className="notice error">This cannot be undone. The name, contact details, photo and sign-in are removed. Results, attendance, certificates and fee records are kept under &ldquo;Deleted account&rdquo;. If you may want them back, suspend the account instead.</p>
              <div className="field"><label htmlFor="reason">Why?</label><input id="reason" name="reason" type="text" required minLength={5} maxLength={300} /></div>
              <label className="row" style={{ gap: 8 }}><input type="checkbox" name="confirm" value="yes" required /><span>Yes, delete {p.name}&apos;s account for ever</span></label>
              <div><button className="btn danger" type="submit">Delete account</button></div>
            </form>
          </details>
        </section>
      )}
      {own && <p className="card muted">This is your own account. Another administrator can change your role or suspend it, so the platform is never left without one.</p>}
    </div>
  );
}
