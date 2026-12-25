import Link from "next/link";
import { notFound } from "next/navigation";
import { checkLessonAction, removeLessonAction } from "@/app/review-actions";
import { KindPill, LessonBody } from "@/components/learning";
import { LessonFiles } from "@/components/lesson-files";
import { Notices } from "@/components/notice";
import { prisma } from "@/lib/db";
import { asRefs, withFiles } from "@/lib/lesson-files";
import { requireCapability } from "@/lib/session";

export const metadata = { title: "Review lessons" };

const STATUS = { DRAFT: ["plain", "Draft"], IN_REVIEW: ["plain", "Draft"], PUBLISHED: ["ok", "Published"] } as const;

// Academic leadership and administrators read a course's lessons here, and remove one that is wrong.
export default async function ReviewContent({ params, searchParams }: { params: Promise<{ courseId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireCapability("content.review");
  const { courseId } = await params;
  const course = await prisma.course.findUnique({ where: { id: courseId }, include: { modules: { orderBy: { sort: "asc" }, include: { lessons: { orderBy: { sort: "asc" }, include: withFiles } } } } });
  if (!course) notFound();
  return (
    <div className="stack lg">
      <div className="stack">
        <p className="small"><Link href="/admin/content">New lessons</Link></p>
        <h1>{course.title}: lessons</h1>
        <p className="muted">Students can already read the published lessons. Mark each one as checked, or remove one that is wrong.</p>
        <Notices params={await searchParams} />
      </div>
      {course.modules.map((m) => (
        <section className="stack" key={m.id} aria-label={m.title}>
          <h2>{m.title}</h2>
          {m.lessons.map((l) => {
            const fresh = l.status === "PUBLISHED" && !l.checkedAt;
            const [cls, label] = fresh ? ["wait", "Published, not checked yet"] : STATUS[l.status];
            return (
              <details className="school" key={l.id} id={`lesson-${l.id}`} open={fresh}>
                <summary>{l.title} <span className={`pill ${cls}`}>{label}</span> <KindPill kind={l.kind} /></summary>
                <div style={{ marginTop: 12 }}><LessonBody text={l.body} /></div>
                <LessonFiles files={asRefs(l.files)} />
                {l.videoUrl && <p className="small" style={{ marginTop: 10 }}>Video: <a href={l.videoUrl} target="_blank" rel="noopener noreferrer">{l.videoUrl}</a></p>}
                {l.resourceUrl && <p className="small" style={{ marginTop: 10 }}>Linked resource: <a href={l.resourceUrl} target="_blank" rel="noopener noreferrer">{l.resourceUrl}</a></p>}
                <div className="row" style={{ marginTop: 14 }}>
                  {fresh && <form action={checkLessonAction}><input type="hidden" name="lessonId" value={l.id} /><button className="btn sm" type="submit">Mark as checked</button></form>}
                </div>
                <details style={{ marginTop: 10 }}>
                  <summary>Something is wrong with this lesson</summary>
                  <form className="form" action={removeLessonAction}>
                    <input type="hidden" name="lessonId" value={l.id} />
                    <div className="field"><label htmlFor={`why-${l.id}`}>What is wrong? The lecturer will see this.</label><input id={`why-${l.id}`} name="reason" type="text" required minLength={5} maxLength={400} /></div>
                    <div className="row">
                      {l.status === "PUBLISHED" && <button className="btn ghost sm" type="submit" name="how" value="hide">Hide it for the lecturer to correct</button>}
                      <button className="btn danger sm" type="submit" name="how" value="delete">Delete the lesson</button>
                    </div>
                    <p className="small muted">Deleting cannot be undone. It also removes the lesson&apos;s files and its record of who completed it.</p>
                  </form>
                </details>
              </details>
            );
          })}
          {m.lessons.length === 0 && <p className="muted">No lessons in this module.</p>}
        </section>
      ))}
      {course.modules.length === 0 && <p className="card">This course has no lessons yet.</p>}
    </div>
  );
}
