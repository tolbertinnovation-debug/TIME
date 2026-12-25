import Link from "next/link";
import { contactOf } from "@/lib/phone";
import { notFound } from "next/navigation";
import { addStudentsAction, assignStaffAction, joinLinkAction, removeStaffAction, setClassStatusAction, updateClassSetupAction } from "@/app/academic-actions";
import { endClassAction } from "@/app/certificate-actions";
import { formatDate } from "@/lib/format";
import { addPeopleAction } from "@/app/people-control-actions";
import { JoinLink } from "@/components/join-link";
import { Notices } from "@/components/notice";
import { Roster } from "@/components/roster";
import { MODE_LABEL, TRACK_LABEL } from "@/lib/academics";
import { prisma } from "@/lib/db";
import { joinUrl } from "@/lib/join";
import { normalisePhone } from "@/lib/phone";
import { can, ROLE_LABEL } from "@/lib/permissions";
import { requireCapability } from "@/lib/session";

export const metadata = { title: "Class" };

export default async function ClassPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await requireCapability("enrolments.view");
  const { id } = await params;
  const cls = await prisma.courseClass.findUnique({
    where: { id },
    include: { course: true, intake: true, studyCentre: true, staff: { include: { user: true }, orderBy: { role: "desc" } }, enrolments: { include: { user: true }, orderBy: { enrolledAt: "asc" } } },
  });
  if (!cls) notFound();
  const manage = can(me.role, "setup.manage");
  // A system administrator may add anyone, not only student accounts.
  const control = can(me.role, "people.control");
  const assigned = new Set(cls.staff.map((s) => s.userId));
  const candidates = manage ? (await prisma.user.findMany({ where: { role: { in: ["LECTURER", "FACILITATOR"] }, status: "ACTIVE" }, orderBy: { name: "asc" } })).filter((u) => !assigned.has(u.id)) : [];
  const active = cls.enrolments.filter((e) => e.status === "ACTIVE").length;
  const centres = manage ? await prisma.studyCentre.findMany({ where: { active: true }, orderBy: { name: "asc" } }) : [];
  const query = await searchParams;
  const find = typeof query.find === "string" ? query.find.trim().slice(0, 80) : "";
  const phoneKey = find ? normalisePhone(find) : null;
  // Student accounts that are not in this class yet: those searched for, or the newest ones.
  const canAdd = manage && cls.status !== "ENDED";
  const students = canAdd ? await prisma.user.findMany({
    where: {
      ...(control ? { id: { notIn: [...assigned] } } : { role: "STUDENT" as const }), status: "ACTIVE", enrolments: { none: { classId: id, status: { in: ["ACTIVE", "COMPLETED"] } } },
      ...(find ? { OR: [
        { AND: find.split(/\s+/).map((w) => ({ name: { contains: w, mode: "insensitive" as const } })) },
        { email: { contains: find, mode: "insensitive" as const } },
        { studentNumber: { contains: find, mode: "insensitive" as const } },
        ...(phoneKey ? [{ phoneKey }] : []),
      ] } : {}),
    },
    orderBy: find ? { name: "asc" } : { createdAt: "desc" }, take: 20, select: { id: true, name: true, email: true, phone: true, studentNumber: true, role: true },
  }) : [];
  return (
    <div className="stack lg">
      <div className="stack">
        <p className="small"><Link href="/admin/classes">All classes</Link></p>
        <h1>{cls.course.title}</h1>
        <p className="muted">{cls.intake.name} · {TRACK_LABEL[cls.track]} · {MODE_LABEL[cls.mode]}{cls.studyCentre ? ` · ${cls.studyCentre.name}` : ""} · {active}{cls.capacity ? ` of ${cls.capacity}` : ""} enrolled</p>
        <Notices params={query} />
        {me.role === "ADMIN" && <p className="small"><Link href={`/teach/${cls.id}`}>Open the teaching view</Link> (lessons, sessions, attendance)</p>}
        {cls.status === "ENDED" && <p className="notice ok">This class ended on {cls.endedAt ? formatDate(cls.endedAt) : "an earlier date"}. Students who passed and have cleared their fees can request their certificate.</p>}
        {manage && cls.status !== "ENDED" && (
          <div className="row">
            <form action={setClassStatusAction}>
              <input type="hidden" name="id" value={cls.id} /><input type="hidden" name="status" value={cls.status === "OPEN" ? "CLOSED" : "OPEN"} />
              <button className="btn ghost sm" type="submit">{cls.status === "OPEN" ? "Stop taking applications" : "Take applications again"}</button>
            </form>
            <form action={endClassAction}><input type="hidden" name="id" value={cls.id} /><button className="btn sm" type="submit">End this class</button></form>
          </div>
        )}
        {manage && cls.mode !== "ONLINE" && !cls.studyCentre && <p className="notice">This {MODE_LABEL[cls.mode].toLowerCase()} class has no study centre yet. Choose one under <strong>Study centre and places</strong>.</p>}
        {manage && cls.status !== "ENDED" && (
          <details>
            <summary>Study centre and places</summary>
            <form className="form" action={updateClassSetupAction}>
              <input type="hidden" name="id" value={cls.id} />
              <div className="grid">
                <div className="field">
                  <label htmlFor="class-centre">Study centre</label>
                  <select id="class-centre" name="studyCentreId" defaultValue={cls.studyCentreId ?? ""}>
                    <option value="">None</option>
                    {centres.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div className="field"><label htmlFor="class-capacity">Places <span className="muted">(empty for no limit)</span></label><input id="class-capacity" name="capacity" type="text" inputMode="numeric" maxLength={4} defaultValue={cls.capacity ?? ""} /></div>
              </div>
              <div><button className="btn sm" type="submit">Save</button></div>
            </form>
          </details>
        )}
        {manage && cls.status === "ENDED" && (
          <form action={endClassAction}><input type="hidden" name="id" value={cls.id} /><input type="hidden" name="reopen" value="yes" /><button className="btn ghost sm" type="submit">Reopen this class</button></form>
        )}
      </div>

      <section className="stack" aria-labelledby="staff-h">
        <h2 id="staff-h">Lecturer and facilitators</h2>
        <div tabIndex={0} className="table-wrap"><table>
          <thead><tr><th>Name</th><th>Role</th><th>Email</th>{manage && <th></th>}</tr></thead>
          <tbody>
            {cls.staff.map((s) => (
              <tr key={s.userId}>
                <td>{s.user.name}</td><td>{ROLE_LABEL[s.role]}</td><td>{contactOf(s.user)}</td>
                {manage && <td><form action={removeStaffAction}><input type="hidden" name="classId" value={cls.id} /><input type="hidden" name="userId" value={s.userId} /><button className="btn ghost sm" type="submit">Remove</button></form></td>}
              </tr>
            ))}
            {cls.staff.length === 0 && <tr><td colSpan={manage ? 4 : 3}>Nobody is assigned yet.</td></tr>}
          </tbody>
        </table></div>
        {manage && (candidates.length > 0 ? (
          <form className="inline-form" action={assignStaffAction}>
            <input type="hidden" name="classId" value={cls.id} />
            <label className="skip" htmlFor="staff-user">Person to assign</label>
            <select id="staff-user" name="userId" required defaultValue="">
              <option value="" disabled>Choose a lecturer or facilitator</option>
              {candidates.map((u) => <option key={u.id} value={u.id}>{u.name} · {ROLE_LABEL[u.role]}</option>)}
            </select>
            <button className="btn sm" type="submit">Assign</button>
          </form>
        ) : <p className="muted small">Every active lecturer and facilitator is already assigned. People get those roles by asking for staff access.</p>)}
      </section>

      {canAdd && (
        <section className="card stack" aria-labelledby="link-h">
          <h2 id="link-h">Registration link</h2>
          {cls.joinCode ? (
            <>
              <p className="muted small">Send this link to your students. They create an account or sign in, then register for this class. Each registration arrives in Approvals for you to accept.</p>
              <JoinLink url={joinUrl(cls.joinCode)} course={cls.course.title} />
              <form className="row" action={joinLinkAction}>
                <input type="hidden" name="classId" value={cls.id} />
                <button className="btn ghost sm" type="submit" name="how" value="new">Replace with a new link</button>
                <button className="btn ghost sm" type="submit" name="how" value="off">Turn the link off</button>
              </form>
            </>
          ) : (
            <form action={joinLinkAction}>
              <input type="hidden" name="classId" value={cls.id} />
              <p className="muted small" style={{ marginBottom: 10 }}>Make a link students can open to register for this class. It works even if the class is not in the public list.</p>
              <button className="btn sm" type="submit" name="how" value="new">Make a registration link</button>
            </form>
          )}
        </section>
      )}

      {canAdd && (
        <section className="card stack" id="add" aria-labelledby="add-h">
          <h2 id="add-h">{control ? "Add people" : "Add students"}</h2>
          <p className="muted small">{control ? "People" : "Students"} need an account on TIME Learning first. {cls.course.tuitionUsd ? `Each new student is charged the tuition of US$${cls.course.tuitionUsd}, and the class opens to them after their first payment.` : "This course has no fee, so the class opens to them at once."}</p>
          <form className="people-search" action="#add" role="search" aria-label="Students to add">
            <div className="field grow"><label htmlFor="find">{control ? "Find a person" : "Find a student"}</label><input id="find" name="find" type="search" defaultValue={find} maxLength={80} placeholder="Name, email, phone or student number" autoComplete="off" /></div>
            <button className="btn ghost" type="submit">Search</button>
          </form>
          {students.length > 0 ? (
            <form className="stack" action={control ? addPeopleAction : addStudentsAction}>
              <input type="hidden" name="classId" value={cls.id} />
              <fieldset className="pick-list">
                <legend className="small muted">{find ? `Accounts matching “${find}”` : (control ? "Newest accounts" : "Newest student accounts")}</legend>
                {students.map((s) => (
                  <label key={s.id}><input type="checkbox" name="ids" value={s.id} /><span><strong>{s.name}</strong><span className="small muted">{[s.role === "STUDENT" ? "" : ROLE_LABEL[s.role], contactOf(s), s.studentNumber].filter(Boolean).join(" · ")}</span></span></label>
                ))}
              </fieldset>
              {control && (
                <div className="field">
                  <label htmlFor="as">Add them as</label>
                  <select id="as" name="as" defaultValue="STUDENT"><option value="STUDENT">Students</option><option value="LECTURER">Lecturers</option><option value="FACILITATOR">Study centre facilitators</option></select>
                  <span className="hint">Adding a student account as a lecturer or facilitator also gives them that role.</span>
                </div>
              )}
              <div><button className="btn" type="submit">{control ? "Add ticked people" : "Add ticked students"}</button></div>
            </form>
          ) : <p className="muted">{find ? `No account matches “${find}”. Ask the person to create an account, or send them the registration link.` : "There are no other student accounts yet. Send your students the registration link."}</p>}
        </section>
      )}

      <section className="stack" aria-labelledby="roster-h">
        <h2 id="roster-h">Students</h2>
        {control && <p className="small muted">Pause stops a student opening this class until you bring them back. Remove takes them out. Their work and payments are kept either way.</p>}
        <Roster enrolments={cls.enrolments} manage={canAdd} control={control} />
      </section>
    </div>
  );
}
