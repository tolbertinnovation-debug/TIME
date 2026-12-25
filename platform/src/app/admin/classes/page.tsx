import Link from "next/link";
import { createClassAction, setClassesStatusAction, setClassStatusAction } from "@/app/academic-actions";
import { Notices } from "@/components/notice";
import { TickAll, TickedCount } from "@/components/tick-all";
import { MODE_LABEL, TRACK_LABEL } from "@/lib/academics";
import { prisma } from "@/lib/db";
import { openDueIntakes, takingApplications } from "@/lib/intakes";
import { can } from "@/lib/permissions";
import { requireCapability } from "@/lib/session";
import { Intro } from "@/components/intro";

export const metadata = { title: "Classes" };
const PAGE = 20;

export default async function Classes({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await requireCapability("enrolments.view");
  const params = await searchParams;
  const manage = can(me.role, "setup.manage");
  await openDueIntakes();
  const allIntakes = await prisma.intake.findMany({ where: { classes: { some: {} } }, orderBy: { startDate: "asc" }, select: { id: true, name: true } });
  const shown = typeof params.intake === "string" ? allIntakes.find((i) => i.id === params.intake) : undefined;
  // Find a class by its course name: there can be dozens of classes in an intake.
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const where = { ...(shown ? { intakeId: shown.id } : {}), ...(q ? { course: { title: { contains: q, mode: "insensitive" as const } } } : {}) };
  // A page at a time, unless the whole list is asked for (to close most of an intake at once).
  const whole = params.all === "1";
  const total = await prisma.courseClass.count({ where });
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(params.page)) || 1));
  const here: Record<string, string> = whole ? { all: "1" } : page > 1 ? { page: String(page) } : {};
  const link = (more: Record<string, string>) => `/admin/classes?${new URLSearchParams({ ...(shown ? { intake: shown.id } : {}), ...(q ? { q } : {}), ...more })}`;
  const [classes, intakes, programs, centres, waiting] = await Promise.all([
    prisma.courseClass.findMany({
      where,
      orderBy: [{ intake: { startDate: "asc" } }, { course: { sort: "asc" } }, { track: "asc" }, { id: "asc" }],
      ...(whole ? {} : { skip: (page - 1) * PAGE, take: PAGE }),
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
        <Intro more={<>A class is one running of a course: an intake, a schedule, and online or blended study. When an intake opens, every course gets a weekday and a Saturday class. To close most of an intake, show only that intake, choose <strong>Show all on one page</strong>, tick the box at the top of the list, then untick the classes that will run.</>}>Close classes that will not run: tick them and choose <strong>Close ticked classes</strong>.</Intro>
        <Notices params={params} />
      </div>
      {allIntakes.length > 0 && (
        <form className="inline-form" method="get">
          <label htmlFor="intake-filter">Show classes of</label>
          <select id="intake-filter" name="intake" defaultValue={shown?.id ?? ""}>
            <option value="">All intakes</option>
            {allIntakes.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
          <label htmlFor="class-q" className="skip">Course name</label>
          <input id="class-q" name="q" type="search" placeholder="Course name" defaultValue={q} />
          <button className="btn sm" type="submit">Show</button>
          {(q || shown) && <Link href="/admin/classes" className="small">Show all</Link>}
        </form>
      )}
      {total > PAGE && <p className="muted small">{total} classes. {whole ? <Link href={link({})}>Show {PAGE} at a time</Link> : <Link href={link({ all: "1" })}>Show all on one page</Link>}</p>}
      {manage && classes.length > 0 && (
        <form id="bulk-classes" className="row" action={setClassesStatusAction}>
          <input type="hidden" name="list" value={link(here).split("?")[1]} />
          <TickedCount form="bulk-classes" />
          <button className="btn sm" type="submit" name="status" value="CLOSED">Close ticked classes</button>
          <button className="btn ghost sm" type="submit" name="status" value="OPEN">Reopen ticked classes</button>
        </form>
      )}
      <div tabIndex={0} className="table-wrap"><table>
        <thead><tr>{manage && <th><TickAll form="bulk-classes" label="Tick every class shown" /><span className="tick-all-text" aria-hidden="true">Tick every class shown</span></th>}<th>Course</th><th>Intake</th><th>Schedule</th><th>Study</th><th>Lecturer</th><th>Enrolled</th><th>Applications</th>{manage && <th></th>}</tr></thead>
        <tbody>
          {classes.map((c) => (
            <tr key={c.id}>
              {manage && <td>{c.status !== "ENDED" && <input type="checkbox" name="ids" value={c.id} form="bulk-classes" aria-label={`Tick ${c.course.title}, ${c.intake.name}, ${TRACK_LABEL[c.track]}`} />}</td>}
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
                      <input type="hidden" name="id" value={c.id} /><input type="hidden" name="from" value="list" /><input type="hidden" name="list" value={link(here).split("?")[1]} />
                      <input type="hidden" name="status" value={c.status === "OPEN" ? "CLOSED" : "OPEN"} />
                      <button className="btn ghost sm" type="submit" aria-label={`${c.status === "OPEN" ? "Close" : "Reopen"} ${c.course.title}, ${TRACK_LABEL[c.track]}`}>{c.status === "OPEN" ? "Close" : "Reopen"}</button>
                    </form>
                  )}
                </td>
              )}
            </tr>
          ))}
          {classes.length === 0 && <tr><td colSpan={manage ? 9 : 7}>{q ? `No class matches "${q}".` : "No classes yet. They are added when an intake opens."}</td></tr>}
        </tbody>
      </table></div>
      {!whole && pages > 1 && (
        <nav className="pager" aria-label="Pages of classes">
          {page > 1 ? <Link className="btn ghost sm" href={link({ page: String(page - 1) })}>Back</Link> : <span />}
          <span className="muted small">Page {page} of {pages}</span>
          {page < pages ? <Link className="btn ghost sm" href={link({ page: String(page + 1) })}>Next</Link> : <span />}
        </nav>
      )}
      {waitingRows.length > 0 && (
        <section className="stack" aria-labelledby="waiting-h">
          <h2 id="waiting-h">Students waiting for a course</h2>
          <p className="muted">They asked to be told when these courses open. Each gets a notification as soon as a class of the course takes applications.</p>
          <div tabIndex={0} className="table-wrap"><table>
            <thead><tr><th>Course</th><th>Waiting</th></tr></thead>
            <tbody>{waitingRows.map((w) => <tr key={w.id}><td>{w.title}</td><td>{w.count}</td></tr>)}</tbody>
          </table></div>
        </section>
      )}
      {manage && (
        <details className="card more-list">
        <summary>Add a class</summary>
        <form className="form" action={createClassAction}>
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
        </details>
      )}
    </div>
  );
}
