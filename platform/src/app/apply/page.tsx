import { applyAction } from "@/app/academic-actions";
import { cancelRequestAction } from "@/app/actions";
import { ApplicantFields } from "@/components/applicant-fields";
import { ClassPicker } from "@/components/class-picker";
import { Notices } from "@/components/notice";
import { RequestStatus } from "@/components/request-status";
import { classLabel, MODE_LABEL, TRACK_LABEL } from "@/lib/academics";
import { prisma } from "@/lib/db";
import { formatDate, formatDateTime } from "@/lib/format";
import { openDueIntakes, takingApplications } from "@/lib/intakes";
import { requireCapability } from "@/lib/session";

export const metadata = { title: "Apply" };

export default async function Apply({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireCapability("classes.apply");
  await openDueIntakes();
  const [classes, requests, mine] = await Promise.all([
    prisma.courseClass.findMany({
      // A course that is not in the public list is joined only through its registration link.
      where: { status: "OPEN", intake: { status: "OPEN" }, course: { active: true } },
      orderBy: [{ intake: { startDate: "asc" } }, { course: { sort: "asc" } }],
      include: { course: { include: { program: true } }, intake: true, studyCentre: true },
    }),
    prisma.approvalRequest.findMany({ where: { requestedById: user.id, type: "APPLICATION" }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.enrolment.findMany({ where: { userId: user.id, status: { in: ["ACTIVE", "COMPLETED"] } }, select: { classId: true } }),
  ]);
  const open = classes.filter((c) => takingApplications(c.intake));
  const taken = new Set([...mine.map((e) => e.classId), ...requests.filter((r) => r.status === "PENDING").map((r) => String((r.payload as { classId?: unknown }).classId))]);
  const available = open.filter((c) => !taken.has(c.id));
  const applied = await prisma.courseClass.findMany({ where: { id: { in: requests.map((r) => String((r.payload as { classId?: unknown }).classId)) } }, include: { course: true, intake: true } });
  const label = new Map(applied.map((c) => [c.id, classLabel(c)]));
  // Coming from a course page (/apply?course=...): choose that course's first open class.
  const params = await searchParams;
  const wanted = typeof params.course === "string" ? params.course : "";
  const chosen = available.find((c) => c.course.id === wanted);
  const wantedTitle = wanted && !chosen ? open.find((c) => c.course.id === wanted)?.course.title ?? (await prisma.course.findUnique({ where: { id: wanted }, select: { title: true } }))?.title : undefined;
  return (
    <div className="stack lg" style={{ maxWidth: 720 }}>
      <div className="stack">
        <h1>Apply to a class</h1>
        <p className="muted">Applying is free. The registrar reviews each application, and you will see the result on this page.</p>
        <Notices params={params} />
        {wantedTitle && <p className="notice">No class of {wantedTitle} is open for you to apply to right now. You can apply to another class below, or <a href="/catalogue">browse the courses</a>.</p>}
      </div>
      {available.length === 0 ? (
        <p className="card">{open.length === 0 ? "No classes are taking applications right now. Check again soon, or contact the TIME admissions office." : "You have applied to, or are enrolled in, every class that is open."}</p>
      ) : (
        <form className="card form" action={applyAction}>
          <ClassPicker
            chosen={chosen?.id}
            classes={available.map((c) => ({ id: c.id, title: c.course.title, program: c.course.program.title, detail: `${c.intake.name} · ${TRACK_LABEL[c.track]} · ${MODE_LABEL[c.mode]}` }))}
            hint={`${[...new Set(available.map((c) => c.intake.registerBy).filter((d): d is Date => !!d).map((d) => formatDate(d)))].map((d) => `Apply by ${d}. `).join("")}Classes start ${[...new Set(available.map((c) => `${formatDate(c.intake.startDate)} (${c.intake.name})`))].join(" or ")}.`}
          />
          <ApplicantFields />
          <button className="btn" type="submit">Send application</button>
        </form>
      )}
      {requests.length > 0 && (
        <section className="stack" aria-labelledby="apps-h">
          <h2 id="apps-h">Your applications</h2>
          <div tabIndex={0} className="table-wrap"><table>
            <thead><tr><th>Sent</th><th>Class</th><th>Status</th><th>Registrar's note</th><th></th></tr></thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r.id}>
                  <td className="nowrap">{formatDateTime(r.createdAt)}</td>
                  <td>{label.get(String((r.payload as { classId?: unknown }).classId)) ?? "A class that was removed"}</td>
                  <td><RequestStatus status={r.status} /></td>
                  <td>{r.decisionNote ?? "—"}</td>
                  <td>{r.status === "PENDING" && <form action={cancelRequestAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="from" value="apply" /><button className="btn ghost sm" type="submit">Cancel</button></form>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>
      )}
    </div>
  );
}
