import Link from "next/link";
import { KindPill } from "@/components/learning";
import { Notices } from "@/components/notice";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { requireCapability } from "@/lib/session";

export const metadata = { title: "New lessons" };

const SHOWN = 50;

// Lessons students can already read that nobody from academic leadership has looked at yet.
export default async function NewLessons({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireCapability("content.review");
  const where = { status: "PUBLISHED" as const, checkedAt: null };
  const [total, lessons, courses] = await Promise.all([
    prisma.lesson.count({ where }),
    prisma.lesson.findMany({ where, orderBy: { updatedAt: "desc" }, take: SHOWN, include: { module: { include: { course: true } } } }),
    prisma.course.findMany({ where: { modules: { some: { lessons: { some: {} } } } }, orderBy: { title: "asc" }, select: { id: true, title: true } }),
  ]);
  return (
    <div className="stack lg">
      <div className="stack">
        <h1>New lessons</h1>
        <p className="muted">Lecturers publish lessons straight to their students. Read new and changed ones here, and delete one that is wrong.</p>
        <Notices params={await searchParams} />
      </div>
      {total === 0 ? <p className="card">Every published lesson has been checked.</p> : (
        <ul className="card lesson-list">
          {lessons.map((l) => (
            <li key={l.id}>
              <span><strong>{l.title}</strong><br /><span className="small muted">{l.module.course.title} · {formatDate(l.updatedAt)}</span> <KindPill kind={l.kind} /></span>
              <Link className="btn ghost sm" href={`/admin/content/${l.module.courseId}#lesson-${l.id}`} aria-label={`Read ${l.title}`}>Read</Link>
            </li>
          ))}
        </ul>
      )}
      {total > SHOWN && <p className="small muted">Showing the newest {SHOWN} of {total}.</p>}
      {courses.length > 0 && (
        <details>
          <summary>All courses with lessons ({courses.length})</summary>
          <ul className="check-list" style={{ marginTop: 10 }}>{courses.map((c) => <li key={c.id}><Link href={`/admin/content/${c.id}`}>{c.title}</Link></li>)}</ul>
        </details>
      )}
    </div>
  );
}
