import Link from "next/link";
import { CourseApply } from "@/components/course-apply";
import { Icon } from "@/components/icons";
import { MODE_LABEL } from "@/lib/academics";
import { schedules } from "@/lib/catalogue";
import { catalogueHref, FEE_FILTERS, feeLines, filtered, lrd, matches, pageNumbers, pageOf, PLANNED_NOTE, readFilters } from "@/lib/catalogue-rules";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { getCurrentUser } from "@/lib/session";

export const metadata = { title: "Programs and courses" };

export default async function Catalogue({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getCurrentUser();
  const [schools, programs] = await Promise.all([
    prisma.school.findMany({ orderBy: { sort: "asc" }, include: { courses: { where: { active: true }, orderBy: { sort: "asc" } } } }),
    prisma.program.findMany({ orderBy: { sort: "asc" } }),
  ]);
  const params = await searchParams;
  const f = readFilters(params, schools.map((s) => s.id));
  const program = new Map(programs.map((p) => [p.id, p]));
  const total = schools.reduce((n, s) => n + s.courses.length, 0);
  // Every matching course in school order, then only one page of them, still grouped under their school.
  const matching = schools.flatMap((s) => s.courses.filter((c) => matches({ ...c, program: program.get(c.programId)?.title ?? "" }, f)).map((c) => ({ school: s, course: c })));
  const count = matching.length;
  const paging = pageOf(params.page, count);
  const shown: { school: (typeof schools)[number]; courses: (typeof schools)[number]["courses"] }[] = [];
  for (const { school, course } of matching.slice(paging.from, paging.to)) {
    const last = shown[shown.length - 1];
    if (last?.school.id === school.id) last.courses.push(course);
    else shown.push({ school, courses: [course] });
  }
  const when = await schedules(shown.flatMap((s) => s.courses.map((c) => c.id)));
  const range = count > paging.to - paging.from ? `Showing ${paging.from + 1}–${paging.to} of ` : "Showing ";
  return (
    <div className="stack lg">
      <header className="hero hero-compact">
        <div className="hero-text">
          <p className="hero-date"><Icon name="grid" size={16} />Programs</p>
          <h1>Find your course</h1>
          <p>{total} courses in {schools.length} schools. Each shows its fee in US$ and Liberian dollars, its length, how it is taught and when it next starts.</p>
        </div>
      </header>
      <form className="card people-search" action="/catalogue" role="search" aria-label="Courses">
        <div className="field grow">
          <label htmlFor="q">Search</label>
          <input id="q" name="q" type="search" defaultValue={f.q} placeholder="e.g. health, QuickBooks, biology" autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor="school">School</label>
          <select id="school" name="school" defaultValue={f.school}>
            <option value="">Every school</option>
            {schools.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="fee">Fee</label>
          <select id="fee" name="fee" defaultValue={f.fee}>
            {Object.entries(FEE_FILTERS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
        </div>
        <div className="row"><button className="btn" type="submit"><Icon name="search" size={18} />Show courses</button>{filtered(f) && <Link className="btn ghost" href="/catalogue">Clear</Link>}</div>
      </form>
      <p className="muted" role="status" id="courses">
        {count === 0 ? `0 of ${total} courses match.` : filtered(f) ? `${range}${count} matching ${count === 1 ? "course" : "courses"} (of ${total}).` : `${range}${total} courses.`}
        {paging.pages > 1 && ` Page ${paging.page} of ${paging.pages}.`}
      </p>
      {count === 0 && (
        <div className="card empty stack">
          <Icon name="search" size={36} />
          <p><strong>No course matches.</strong></p>
          <p className="muted">Try another word, or <Link href="/catalogue">see every course</Link>.</p>
        </div>
      )}
      {shown.map(({ school: s, courses }) => (
        <section key={s.id} className="stack" aria-labelledby={`s-${s.id}`}>
          <div className="school-head">
            <h2 id={`s-${s.id}`}>{s.title}</h2>
            <p className="muted small">{s.blurb}</p>
          </div>
          <ul className="course-grid" aria-label={s.title}>
            {courses.map((c) => {
              const p = program.get(c.programId);
              const fee = feeLines(c);
              const next = when.get(c.id);
              return (
                <li key={c.id} className="card course-card">
                  <p className="course-program">{p?.short ?? p?.title}</p>
                  <h3><Link href={`/catalogue/${c.id}`}>{c.title}</Link></h3>
                  <dl className="course-meta">
                    <div><dt>Fee</dt><dd><strong>{fee.amount}</strong>{c.tuitionUsd != null && <span className="muted"> · {lrd(c.tuitionUsd)}</span>}</dd></div>
                    <div><dt>Length</dt><dd>{c.duration ?? "Ask admissions"}</dd></div>
                    <div><dt>Taught</dt><dd>{MODE_LABEL[c.deliveryMode]}{c.deliveryConfirmed ? "" : " (planned)"}</dd></div>
                    {next && <div><dt>Starts</dt><dd>{formatDate(next.start)}</dd></div>}
                  </dl>
                  <div className="course-actions">
                    <Link className="btn ghost sm" href={`/catalogue/${c.id}`}>Details</Link>
                    <CourseApply courseId={c.id} open={Boolean(next?.open)} when={next?.when} role={user?.role ?? null} compact />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {paging.pages > 1 && (
        <nav className="pages" aria-label="Pages of courses">
          {paging.page > 1 ? <Link className="btn ghost sm" href={catalogueHref(f, paging.page - 1)} rel="prev">← Previous</Link> : <span className="btn ghost sm" aria-disabled="true">← Previous</span>}
          <ol>
            {pageNumbers(paging.page, paging.pages).map((n, i) => (
              <li key={n ?? `gap-${i}`}>
                {n === null ? <span className="muted">…</span>
                  : n === paging.page ? <span className="page-now" aria-current="page">{n}</span>
                  : <Link href={catalogueHref(f, n)} aria-label={`Page ${n}`}>{n}</Link>}
              </li>
            ))}
          </ol>
          {paging.page < paging.pages ? <Link className="btn ghost sm" href={catalogueHref(f, paging.page + 1)} rel="next">Next →</Link> : <span className="btn ghost sm" aria-disabled="true">Next →</span>}
        </nav>
      )}
      <p className="small muted">{PLANNED_NOTE} Fees are tuition only: a registration fee of US$15 may apply, and the exit examination fee is US$10 (LRD 1,700).</p>
    </div>
  );
}
