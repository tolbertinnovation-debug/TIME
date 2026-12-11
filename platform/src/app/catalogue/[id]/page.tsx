import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CourseApply } from "@/components/course-apply";
import { Icon } from "@/components/icons";
import { Notices } from "@/components/notice";
import { MODE_LABEL, TRACK_LABEL } from "@/lib/academics";
import { schedules, WEBSITE } from "@/lib/catalogue";
import { feeLines, PLANNED_NOTE } from "@/lib/catalogue-rules";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { getCurrentUser } from "@/lib/session";

const MODE_TEXT = {
  ON_CAMPUS: "Classes at the Margibi campus, with materials posted online.",
  BLENDED: "Weekly online lessons plus in-person sessions with your lecturer.",
  ONLINE: "Fully online, with live sessions and an online final assessment.",
} as const;

const find = (id: string) =>
  prisma.course.findFirst({ where: { id, active: true }, include: { school: true, program: true } });

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const course = await find((await params).id);
  return { title: course ? course.title : "Course not found" };
}

export default async function CoursePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const [user, course] = await Promise.all([getCurrentUser(), find(id)]);
  if (!course) notFound();
  const waiting = user ? Boolean(await prisma.courseInterest.findUnique({ where: { userId_courseId: { userId: user.id, courseId: course.id } } })) : false;
  const next = (await schedules([course.id])).get(course.id);
  const fee = feeLines(course);
  const blendedSplit = course.programId === "special-education" ? "About 60% online and 40% in person." : MODE_TEXT[course.deliveryMode];
  const lecturers = next?.lecturers.length ? next.lecturers : course.lecturer ? [course.lecturer] : [];
  const ask = encodeURIComponent(`Hello TIME Inc., I would like to know more about the ${course.title} course.`);
  return (
    <div className="stack lg course-page">
      <Notices params={await searchParams} />
      <p className="small"><Link href="/catalogue">All courses</Link> · <Link href={`/catalogue?school=${course.schoolId}`}>{course.school.title}</Link></p>
      <header className="hero hero-compact">
        <div className="hero-text">
          <p className="hero-date"><Icon name="book" size={16} />{course.program.short ?? course.program.title}</p>
          <h1>{course.title}</h1>
          {course.program.summary && <p>{course.program.summary}</p>}
        </div>
      </header>
      <div className="course-layout">
        <section className="card stack" aria-labelledby="facts-h">
          <h2 id="facts-h">At a glance</h2>
          <dl className="course-facts">
            <div><dt>Fee</dt><dd><strong>{fee.amount}</strong> <span className="muted">{fee.detail}</span></dd></div>
            <div><dt>Length</dt><dd>{course.duration ?? "Confirmed by admissions"}</dd></div>
            <div><dt>How it is taught</dt><dd>{MODE_LABEL[course.deliveryMode]}{course.deliveryConfirmed ? "" : " (planned)"}. {blendedSplit}</dd></div>
            <div><dt>Next start</dt><dd>{next ? <>Classes begin {formatDate(next.start)}{next.registerBy && <>; register by {formatDate(next.registerBy)}</>}.</> : "The next start date will be announced soon."}</dd></div>
            {course.programId !== "special-education" && (
              <div><dt>Class times</dt><dd>{next?.tracks.length ? next.tracks.map((t) => TRACK_LABEL[t]).join(" or ") : "Weekday afternoons or Saturdays"}</dd></div>
            )}
            {lecturers.length > 0 && <div><dt>{lecturers.length > 1 ? "Lecturers" : "Lecturer"}</dt><dd>{lecturers.join(", ")}</dd></div>}
            <div><dt>School</dt><dd>{course.school.title}</dd></div>
            <div><dt>Program</dt><dd>{course.program.page ? <a href={WEBSITE + course.program.page}>{course.program.title}</a> : course.program.title}</dd></div>
          </dl>
          {!course.deliveryConfirmed && <p className="small muted">{PLANNED_NOTE}</p>}
        </section>
        <aside className="stack">
          <section className="card stack" aria-labelledby="apply-h">
            <h2 id="apply-h">Apply</h2>
            <CourseApply courseId={course.id} open={Boolean(next?.open)} when={next?.when} role={user?.role ?? null} waiting={waiting} />
            <p className="small muted">Questions first? <a href={`https://wa.me/231888901848?text=${ask}`} target="_blank" rel="noopener">Ask admissions on WhatsApp</a>.</p>
          </section>
          {course.program.learn.length > 0 && (
            <section className="card stack" aria-labelledby="learn-h">
              <h2 id="learn-h">What the program develops</h2>
              <ul className="check-list">{course.program.learn.map((l) => <li key={l}>{l}</li>)}</ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
