import { createCentreAction, createIntakeAction, setIntakeStatusAction, updateIntakeDatesAction } from "@/app/academic-actions";
import { Notices } from "@/components/notice";
import { INTAKE_LABEL } from "@/lib/academics";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { openDueIntakes, takingApplications } from "@/lib/intakes";
import { requireCapability } from "@/lib/session";

export const metadata = { title: "Intakes and centres" };

const PILL = { PLANNED: "plain", OPEN: "ok", CLOSED: "bad" } as const;
const NEXT = { PLANNED: [["OPEN", "Open for applications"]], OPEN: [["CLOSED", "Close applications"]], CLOSED: [["OPEN", "Reopen"]] } as const;

export default async function Setup({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireCapability("setup.manage");
  await openDueIntakes();
  const [intakes, centres] = await Promise.all([
    prisma.intake.findMany({ orderBy: { startDate: "asc" }, include: { _count: { select: { classes: true } } } }),
    prisma.studyCentre.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { classes: true } } } }),
  ]);
  return (
    <div className="stack lg">
      <div className="stack"><h1>Intakes and study centres</h1><Notices params={await searchParams} /></div>

      <section className="stack" aria-labelledby="intakes-h">
        <h2 id="intakes-h">Intakes</h2>
        <div className="card stack">
          <p><strong>How an intake opens.</strong> On its <em>applications open</em> date, an intake opens by itself: every course gets a weekday and a Saturday class, and students can apply until the <em>register by</em> date. Then close the classes that will not run on the <a href="/admin/classes">Classes</a> page. <strong>Open for applications</strong> does the same at once.</p>
          <p className="small muted">An intake with no opening date waits until you open it. Students who asked to be told about a course get a notification when it opens.</p>
        </div>
        <div tabIndex={0} className="table-wrap"><table>
          <thead><tr><th>Intake</th><th>Classes start</th><th>Applications open</th><th>Register by</th><th>Classes</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {intakes.map((i) => (
              <tr key={i.id}>
                <td><strong>{i.name}</strong></td>
                <td className="nowrap">{formatDate(i.startDate)}</td>
                <td className="nowrap">{i.opensOn ? formatDate(i.opensOn) : <span className="muted">When you open it</span>}</td>
                <td className="nowrap">{i.registerBy ? formatDate(i.registerBy) : "—"}</td>
                <td>{i._count.classes}</td>
                <td><span className={`pill ${PILL[i.status]}`}>{INTAKE_LABEL[i.status]}</span>{i.status === "OPEN" && !takingApplications(i) && <div className="small muted">Registration date has passed</div>}</td>
                <td>
                  {NEXT[i.status].map(([status, label]) => (
                    <form key={status} action={setIntakeStatusAction}>
                      <input type="hidden" name="id" value={i.id} /><input type="hidden" name="status" value={status} />
                      <button className="btn ghost sm" type="submit">{label}</button>
                    </form>
                  ))}
                  <details className="small">
                    <summary>Change dates</summary>
                    <form className="form" action={updateIntakeDatesAction}>
                      <input type="hidden" name="id" value={i.id} />
                      <div className="field"><label htmlFor={`opens-${i.id}`}>Applications open</label><input id={`opens-${i.id}`} name="opensOn" type="date" defaultValue={i.opensOn?.toISOString().slice(0, 10)} /></div>
                      <div className="field"><label htmlFor={`reg-${i.id}`}>Register by</label><input id={`reg-${i.id}`} name="registerBy" type="date" defaultValue={i.registerBy?.toISOString().slice(0, 10)} /></div>
                      <div><button className="btn sm" type="submit">Save dates</button></div>
                    </form>
                  </details>
                </td>
              </tr>
            ))}
            {intakes.length === 0 && <tr><td colSpan={7}>No intakes yet.</td></tr>}
          </tbody>
        </table></div>
        <form className="card form" action={createIntakeAction}>
          <h3>Add an intake</h3>
          <div className="grid">
            <div className="field"><label htmlFor="intake-name">Name</label><input id="intake-name" name="name" type="text" required maxLength={60} placeholder="March 2028" /></div>
            <div className="field"><label htmlFor="intake-start">Classes start</label><input id="intake-start" name="startDate" type="date" required /></div>
            <div className="field"><label htmlFor="intake-opens">Applications open <span className="muted">(optional)</span></label><input id="intake-opens" name="opensOn" type="date" /></div>
            <div className="field"><label htmlFor="intake-register">Register by <span className="muted">(optional)</span></label><input id="intake-register" name="registerBy" type="date" /></div>
          </div>
          <div><button className="btn" type="submit">Add intake</button></div>
        </form>
      </section>

      <section className="stack" aria-labelledby="centres-h">
        <h2 id="centres-h">Study centres</h2>
        <p className="muted">Where blended classes meet in person.</p>
        <div tabIndex={0} className="table-wrap"><table>
          <thead><tr><th>Centre</th><th>County</th><th>Address</th><th>Classes</th></tr></thead>
          <tbody>
            {centres.map((c) => <tr key={c.id}><td><strong>{c.name}</strong></td><td>{c.county}</td><td>{c.address ?? "—"}</td><td>{c._count.classes}</td></tr>)}
            {centres.length === 0 && <tr><td colSpan={4}>No study centres yet. Add the Margibi campus first.</td></tr>}
          </tbody>
        </table></div>
        <form className="card form" action={createCentreAction}>
          <h3>Add a study centre</h3>
          <div className="grid">
            <div className="field"><label htmlFor="centre-name">Name</label><input id="centre-name" name="name" type="text" required maxLength={80} placeholder="Margibi campus" /></div>
            <div className="field"><label htmlFor="centre-county">County</label><input id="centre-county" name="county" type="text" required maxLength={60} /></div>
            <div className="field"><label htmlFor="centre-address">Address <span className="muted">(optional)</span></label><input id="centre-address" name="address" type="text" maxLength={200} /></div>
          </div>
          <div><button className="btn" type="submit">Add study centre</button></div>
        </form>
      </section>
    </div>
  );
}
