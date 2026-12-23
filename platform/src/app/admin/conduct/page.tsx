import Link from "next/link";
import { handleReportAction } from "@/app/profile-actions";
import { Notices } from "@/components/notice";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { can, ROLE_LABEL, type Role } from "@/lib/permissions";
import { requireCapability } from "@/lib/session";
import { Intro } from "@/components/intro";

export const metadata = { title: "Reported people" };

export default async function Conduct({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireCapability("people.moderate");
  const [open, done] = await Promise.all([
    prisma.personReport.findMany({ where: { handledAt: null }, orderBy: { createdAt: "asc" }, include: { reporter: { select: { id: true, name: true } }, reported: { select: { id: true, name: true, role: true } } } }),
    prisma.personReport.findMany({ where: { handledAt: { not: null } }, orderBy: { handledAt: "desc" }, take: 20, include: { reporter: { select: { name: true } }, reported: { select: { id: true, name: true } }, handledBy: { select: { name: true } } } }),
  ]);
  const manage = can(user.role, "users.view");
  return (
    <div className="stack lg">
      <div className="stack">
        <h1>Reported people</h1>
        <Intro more="Students and staff report someone from their profile or from a chat message. To stop someone using the platform, suspend their account under Accounts.">Look into each report, talk to the people involved, and mark it as dealt with.</Intro>
        <Notices params={await searchParams} />
      </div>
      {open.length === 0 ? <div className="card empty"><p><strong>No reports waiting.</strong></p></div> : (
        <ul className="stack" aria-label="Reports waiting">
          {open.map((r) => (
            <li key={r.id} className="card stack">
              <p><strong><Link href={`/people/${r.reported.id}`}>{r.reported.name}</Link></strong> <span className="muted small">· {ROLE_LABEL[r.reported.role as Role]}</span>{manage && <> · <Link className="small" href={`/admin/users?${new URLSearchParams({ q: r.reported.name })}`}>Account</Link></>}</p>
              <p className="small muted">Reported by {r.reporter ? <Link href={`/people/${r.reporter.id}`}>{r.reporter.name}</Link> : "a removed account"} on {formatDateTime(r.createdAt)}</p>
              <p className="profile-bio">{r.reason}</p>
              {r.quote && <blockquote className="report-quote"><span className="small muted">The message they reported:</span><br />{r.quote}</blockquote>}
              <form action={handleReportAction}><input type="hidden" name="reportId" value={r.id} /><button className="btn ghost sm" type="submit">Mark as dealt with</button></form>
            </li>
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <section className="stack" aria-labelledby="done-h">
          <h2 id="done-h">Recently dealt with</h2>
          <div tabIndex={0} className="table-wrap"><table>
            <thead><tr><th>About</th><th>Reported by</th><th>Dealt with</th></tr></thead>
            <tbody>{done.map((r) => <tr key={r.id}><td><Link href={`/people/${r.reported.id}`}>{r.reported.name}</Link></td><td>{r.reporter?.name ?? "A removed account"}</td><td>{r.handledBy?.name ?? "—"} · {r.handledAt ? formatDateTime(r.handledAt) : ""}</td></tr>)}</tbody>
          </table></div>
        </section>
      )}
    </div>
  );
}
