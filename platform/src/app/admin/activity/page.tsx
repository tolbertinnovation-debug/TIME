import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { requireCapability } from "@/lib/session";
import type { Prisma } from "@/generated/prisma/client";
import { Intro } from "@/components/intro";

export const metadata = { title: "Activity" };
const PAGE = 50;

// Groups of actions, matched on the first part of the action name.
const GROUPS = {
  auth: "Sign-ins", account: "New accounts", user: "Account changes", approval: "Approvals",
  setup: "Intakes, centres and classes", class: "Class staff", enrolment: "Enrolments",
  content: "Lessons", learning: "Learning progress", assessment: "Assessments", grade: "Marks", result: "Results",
  fee: "Fees and charges", payment: "Payments", certificate: "Certificates", discussion: "Class discussions", support: "Help desk", sponsor: "Sponsors", setting: "Settings", session: "Sessions", attendance: "Attendance", announcement: "Announcements",
  class_chat: "Class chats: removed and paused", community: "TIME Community", messages: "Messages to groups", people: "Reported people", evaluation: "Course evaluations", report: "Reports downloaded", transcript: "Transcripts opened",
} as const;

export default async function Activity({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireCapability("activity.view");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const group = typeof params.group === "string" && params.group in GROUPS ? (params.group as keyof typeof GROUPS) : null;
  const page = Math.max(1, Number(params.page) || 1);
  const where: Prisma.AuditLogWhereInput = {
    ...(q ? { OR: [{ summary: { contains: q, mode: "insensitive" } }, { actorLabel: { contains: q, mode: "insensitive" } }] } : {}),
    ...(group ? { action: { startsWith: `${group}.` } } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE }),
    prisma.auditLog.count({ where }),
  ]);
  const link = (p: number) => `/admin/activity?${new URLSearchParams({ ...(q ? { q } : {}), ...(group ? { group } : {}), page: String(p) })}`;
  return (
    <div className="stack lg">
      <div className="stack">
        <h1>Activity</h1>
        <Intro more="Sign-ins, account changes, approvals, enrolments, lessons, learning progress and attendance are all recorded.">Everything that happens on the platform. Entries cannot be edited or removed.</Intro>
        <form className="inline-form" method="get" role="search">
          <label className="skip" htmlFor="q">Search by person or words</label>
          <input id="q" name="q" type="search" placeholder="Person or words" defaultValue={q} />
          <label className="skip" htmlFor="group">Kind of activity</label>
          <select id="group" name="group" defaultValue={group ?? ""}>
            <option value="">All activity</option>
            {Object.entries(GROUPS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button className="btn sm" type="submit">Filter</button>
        </form>
        <p className="muted small">{total} {total === 1 ? "entry" : "entries"}</p>
      </div>
      <div tabIndex={0} className="table-wrap"><table className="log">
        <thead><tr><th>When</th><th>Who</th><th>What happened</th><th>Kind</th></tr></thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id}>
              <td className="nowrap">{formatDateTime(a.createdAt)}</td>
              <td>{a.actorLabel}</td>
              <td>{a.summary}</td>
              <td><code>{a.action}</code></td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={4}>No activity matches.</td></tr>}
        </tbody>
      </table></div>
      {total > PAGE && (
        <div className="pager">
          {page > 1 ? <a className="btn ghost sm" href={link(page - 1)}>Newer</a> : <span />}
          <span className="muted small">Page {page} of {Math.ceil(total / PAGE)}</span>
          {page * PAGE < total ? <a className="btn ghost sm" href={link(page + 1)}>Older</a> : <span />}
        </div>
      )}
    </div>
  );
}
