import Link from "next/link";
import { applyAction } from "@/app/academic-actions";
import { ApplicantFields } from "@/components/applicant-fields";
import { Icon } from "@/components/icons";
import { Notices } from "@/components/notice";
import { MODE_LABEL, TRACK_LABEL } from "@/lib/academics";
import { feeLines } from "@/lib/catalogue-rules";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { can } from "@/lib/permissions";
import { getCurrentUser } from "@/lib/session";

export const metadata = { title: "Register for a class", robots: { index: false } };

// Where a class's registration link leads: the class, and the form to register for it.
export default async function Join({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { code } = await params;
  const [user, cls] = await Promise.all([
    getCurrentUser(),
    prisma.courseClass.findUnique({ where: { joinCode: code }, include: { course: true, intake: true, studyCentre: true, staff: { where: { role: "LECTURER" }, include: { user: { select: { name: true } } } } } }),
  ]);
  if (!cls || cls.status === "ENDED") {
    return (
      <div className="card stack" style={{ maxWidth: 520, margin: "32px auto" }}>
        <h1>This link no longer works</h1>
        <p className="muted">Ask the person who sent it, or the TIME office, for a new registration link.</p>
        <div><Link className="btn" href="/catalogue">See TIME&apos;s courses</Link></div>
      </div>
    );
  }
  const [enrolment, waiting] = user ? await Promise.all([
    prisma.enrolment.findUnique({ where: { userId_classId: { userId: user.id, classId: cls.id } }, select: { status: true } }),
    prisma.approvalRequest.findFirst({ where: { requestedById: user.id, type: "APPLICATION", status: "PENDING", payload: { path: ["classId"], equals: cls.id } }, select: { id: true } }),
  ]) : [null, null];
  const fee = cls.course.tuitionUsd == null && !cls.course.active ? null : feeLines(cls.course);
  const next = encodeURIComponent(`/join/${code}`);
  return (
    <div className="stack lg" style={{ maxWidth: 720 }}>
      <header className="hero hero-compact">
        <div className="hero-text">
          <p className="hero-date"><Icon name="book" size={16} />Register for a class</p>
          <h1>{cls.course.title}</h1>
          <p>{cls.intake.name} · {TRACK_LABEL[cls.track]} · {MODE_LABEL[cls.mode]}{cls.studyCentre ? ` · ${cls.studyCentre.name}` : ""}</p>
        </div>
      </header>
      <Notices params={await searchParams} />
      <section className="card" aria-label="About this class">
        <dl className="course-facts">
          <div><dt>Classes start</dt><dd>{formatDate(cls.intake.startDate)}</dd></div>
          {fee && <div><dt>Fee</dt><dd><strong>{fee.amount}</strong> <span className="muted">{fee.detail}</span></dd></div>}
          {cls.staff.length > 0 && <div><dt>{cls.staff.length > 1 ? "Lecturers" : "Lecturer"}</dt><dd>{cls.staff.map((s) => s.user.name).join(", ")}</dd></div>}
        </dl>
      </section>
      {!user ? (
        <section className="card stack" aria-labelledby="start-h">
          <h2 id="start-h">First, your account</h2>
          <p className="muted">You need a free TIME Learning account. You will come straight back here to register.</p>
          <div className="row"><Link className="btn" href={`/sign-up?next=${next}`}>Create an account</Link><Link className="btn ghost" href={`/sign-in?next=${next}`}>I already have an account</Link></div>
        </section>
      ) : enrolment?.status === "ACTIVE" || enrolment?.status === "COMPLETED" ? (
        <section className="card stack"><p><strong>You are already in this class.</strong></p><div><Link className="btn" href="/my-classes">Go to My classes</Link></div></section>
      ) : waiting ? (
        <section className="card stack"><p><strong>You have registered.</strong> The registrar will reply, and you will get a notification.</p><div><Link className="btn ghost" href="/apply">See your applications</Link></div></section>
      ) : !can(user.role, "classes.apply") ? (
        <p className="card">This link is for students. You are signed in with a staff account, so there is nothing to do here.</p>
      ) : (
        <form className="card form" action={applyAction}>
          <h2>Register</h2>
          <input type="hidden" name="code" value={code} />
          <ApplicantFields />
          <p className="small muted">Registering is free. The registrar accepts each registration, and you get a notification.</p>
          <div><button className="btn" type="submit">Register for this class</button></div>
        </form>
      )}
    </div>
  );
}
