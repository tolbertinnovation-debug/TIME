import Link from "next/link";
import { createClassAction, setClassStatusAction } from "@/app/academic-actions";
import { Notices } from "@/components/notice";
import { MODE_LABEL, TRACK_LABEL } from "@/lib/academics";
import { prisma } from "@/lib/db";
import { openDueIntakes, takingApplications } from "@/lib/intakes";
import { can } from "@/lib/permissions";
import { requireCapability } from "@/lib/session";

export const metadata = { title: "Classes" };

export default async function Classes({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await requireCapability("enrolments.view");
  const params = await searchParams;
  const manage = can(me.role, "setup.manage");
  await openDueIntakes();
  const [classes, intakes, programs, centres, waiting] = await Promise.all([
    prisma.courseClass.findMany({
      orderBy: [{ intake: { startDate: "asc" } }, { course: { sort: "asc" } }],
      include: { course: true, intake: true, studyCentre: true, staff: { include: { user: true } }, _count: { select: { enrolments: { where: { status: "ACTIVE" } } } } },
    }),
    manage ? prisma.intake.findMany({ where: { status: { not: "CLOSED" } }, orderBy: { startDate: "asc" } }) : [],
    manage ? prisma.program.findMany({ orderBy: { sort: "asc" }, include: { courses: { where: { active: true }, orderBy: { sort: "asc" } } } }) : [],
    manage ? prisma.studyCentre.findMany({ where: { active: true }, orderBy: { name: "asc" } }) : [],
    prisma.courseInterest.groupBy({ by: ["courseId"], _count: { _all: true } }),
  ]);
  const waitingCourses = waiting.length
    ? await prisma.course.findMany({ where: { id: { in: waiting.map((w) => w.courseId) } }, select: { id: true, title: true } })
    : [];
  const titleOf = new Map(waitingCourses.map((c) => [c.id, c.title]));
  const waitingRows = waiting.map((w) => ({ id: w.courseId, title: titleOf.get(w.courseId) ?? w.courseId, count: w._count._all })).sort((a, b) => b.count - a.count);
  return (
    <div className="stack lg">
      <div className="stack">
        <h1>Classes</h1>
        <p className="muted">A class is one running of a course: an intake, a schedule, and online or blended study. When an intake opens, every course gets a weekday and a Saturday class. Close the ones that will not run, so students cannot apply to them.</p>
        <Notices params={params} />
      </div>
      <div className="table-wrap"><table>
        <thead><tr><th>Course</th><th>Intake</th><th>Schedule</th><th>Study</th><th>Lecturer</th><th>Enrolled</th><th>Applications</th>{manage && <th></th>}</tr></thead>
        <tbody>
          {classes.map((c) => (
            <tr key={c.id}>
              <td><Link href={`/admin/classes/${c.id}`}><strong>{c.course.title}</strong></Link></td>
              <td>{c.intake.name}</td>
              <td>{TRACK_LABEL[c.track]}</td>
              <td>{MODE_LABEL[c.mode]}{c.studyCentre ? ` · ${c.studyCentre.name}` : ""}</td>
              <td>{c.staff.filter((s) => s.role === "LECTURER").map((s) => s.user.name).join(", ") || <span className="pill wait">Not assigned</span>}</td>
              <td>{c._count.enrolments}{c.capacity ? ` of ${c.capacity}` : ""}</td>
              <td><span className={`pill ${c.status === "OPEN" && takingApplications(c.intake) ? "ok" : "plain"}`}>{c.status === "ENDED" ? "Ended" : c.status === "OPEN" && takingApplications(c.intake) ? "Open" : c.status === "OPEN" && c.intake.status === "PLANNED" ? "Opens with the intake" : "Closed"}</span></td>
              {manage && (
                <td>
                  {c.status !== "ENDED" && (
                    <form action={setClassStatusAction}>
                      <input type="hidden" name="id" value={c.id} /><input type="hidden" name="from" value="list" />
                      <input type="hidden" name="status" value={c.status === "OPEN" ? "CLOSED" : "OPEN"} />
                      <button className="btn ghost sm" type="submit" aria-label={`${c.status === "OPEN" ? "Close" : "Reopen"} ${c.course.title}, ${TRACK_LABEL[c.track]}`}>{c.status === "OPEN" ? "Close" : "Reopen"}</button>
                    </form>
                  )}
                </td>
              )}
            </tr>
          ))}
          {classes.length === 0 && <tr><td colSpan={manage ? 8 : 7}>No classes yet. They are added when an intake opens.</td></tr>}
        </tbody>
      </table></div>
      {waitingRows.length > 0 && (
        <section className="stack" aria-labelledby="waiting-h">
          <h2 id="waiting-h">Students waiting for a course</h2>
          <p className="muted">They asked to be told when these courses open. Each gets a notification as soon as a class of the course takes applications.</p>
          <div className="table-wrap"><table>
            <thead><tr><th>Course</th><th>Waiting</th></tr></thead>
            <tbody>{waitingRows.map((w) => <tr key={w.id}><td>{w.title}</td><td>{w.count}</td></tr>)}</tbody>
          </table></div>
        </section>
      )}
      {manage && (
        <form className="card form" action={createClassAction}>
          <h2>Add a class</h2>
          <div className="grid">
            <div className="field">
              <label htmlFor="courseId">Course</label>
              <select id="courseId" name="courseId" required defaultValue="">
                <option value="" disabled>Choose a course</option>
                {programs.map((p) => <optgroup key={p.id} label={p.title}>{p.courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</optgroup>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="intakeId">Intake</label>
              <select id="intakeId" name="intakeId" required defaultValue="">
                <option value="" disabled>Choose an intake</option>
                {intakes.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
            </div>
            <div className="field"><label htmlFor="track">Schedule</label><select id="track" name="track" required>{Object.entries(TRACK_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div className="field"><label htmlFor="mode">Study</label><select id="mode" name="mode" required><option value="BLENDED">Blended</option><option value="ONLINE">Online</option></select></div>
            <div className="field">
              <label htmlFor="studyCentreId">Study centre <span className="muted">(needed for blended)</span></label>
              <select id="studyCentreId" name="studyCentreId" defaultValue=""><option value="">None</option>{centres.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            </div>
            <div className="field"><label htmlFor="capacity">Places <span className="muted">(optional)</span></label><input id="capacity" name="capacity" type="text" inputMode="numeric" maxLength={4} /></div>
          </div>
          <div><button className="btn" type="submit">Add class</button></div>
        </form>
      )}
    </div>
  );
}
