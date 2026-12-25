import { SubNav } from "@/components/sub-nav";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { Icon } from "@/components/icons";
import { Online } from "@/components/online";
import { presenceFor } from "@/lib/presence";
import { Notices } from "@/components/notice";
import { prisma } from "@/lib/db";
import { writableAmong } from "@/lib/messages";
import { directory, personLine, SCOPES, type Scope } from "@/lib/people";
import { requireUser } from "@/lib/session";

export const metadata = { title: "People" };

const SCOPE_LABEL: Record<Scope, string> = { all: "Everyone", classmates: "My classmates", students: "Students", staff: "Staff" };
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default async function People({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = await searchParams;
  const q = one(params.q).slice(0, 60);
  const scope: Scope = (SCOPES as readonly string[]).includes(one(params.scope)) ? (one(params.scope) as Scope) : "all";
  const schools = await prisma.school.findMany({ orderBy: { sort: "asc" }, select: { id: true, title: true } });
  const school = schools.some((s) => s.id === one(params.school)) ? one(params.school) : "";
  const people = await directory(user, { q, scope, school });
  const writable = await writableAmong(user, people.map((p) => p.id));
  const active = await presenceFor(writable);
  const link = (next: Partial<{ q: string; scope: string; school: string }>) => {
    const p = new URLSearchParams(Object.entries({ q, scope, school, ...next }).filter(([, v]) => v && v !== "all") as [string, string][]);
    return `/people${p.size ? `?${p}` : ""}`;
  };
  return (
    <div className="stack lg">
      <header className="hero hero-compact">
        <div className="hero-text">
          <p className="hero-date"><Icon name="users" size={16} />People</p>
          <h1>Students and staff across TIME</h1>
          <p>Find your classmates and students from every TIME school, see their profiles and send them a message.</p>
          <div className="hero-actions">
            <Link className="btn light-solid sm" href="/community"><Icon name="globe" size={16} />TIME Community chat</Link>
            <Link className="btn light-solid sm" href="/account/settings"><Icon name="camera" size={16} />Your profile</Link>
          </div>
        </div>
      </header>
      <Notices params={params} />
      <form className="card people-search" action="/people" role="search">
        <div className="field grow">
          <label htmlFor="q">Search</label>
          <input id="q" name="q" type="search" defaultValue={q} placeholder="A name, a county or a course" autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor="school">School</label>
          <select id="school" name="school" defaultValue={school}>
            <option value="">Every school</option>
            {schools.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </select>
        </div>
        {scope !== "all" && <input type="hidden" name="scope" value={scope} />}
        <div><button className="btn" type="submit"><Icon name="search" size={18} />Search</button></div>
      </form>
      <SubNav label="Show">
        {SCOPES.map((s) => <Link key={s} href={link({ scope: s })} aria-current={s === scope ? "page" : undefined} className={s === scope ? "active" : undefined}>{SCOPE_LABEL[s]}</Link>)}
      </SubNav>
      {people.length === 0 ? (
        <div className="card empty stack">
          <Icon name="users" size={36} />
          <p><strong>Nobody found.</strong></p>
          <p className="muted">{scope === "classmates" ? "When you join a class, your classmates appear here." : "Try a different name, or look at everyone."}</p>
        </div>
      ) : (
        <ul className="people-grid" aria-label="People">
          {people.map((p) => (
            <li key={p.id} className="card person-card">
              <Link className="person-main" href={`/people/${p.id}`}>
                <Online online={active.get(p.id)?.online} seen={active.get(p.id)?.seen}><Avatar name={p.name} photo={p.photo} size={56} /></Online>
                <span className="person-text">
                  <strong>{p.name}</strong>
                  <span className="small muted">{personLine(p)}</span>
                  {active.get(p.id)?.seen && <span className={`small presence-text ${active.get(p.id)!.online ? "now" : "muted"}`}>{active.get(p.id)!.seen}</span>}
                  {(p.county || p.classmate) && <span className="person-tags">{p.classmate && <span className="pill ok">Classmate</span>}{p.county && <span className="small muted">{p.county}</span>}</span>}
                </span>
              </Link>
              {writable.has(p.id) && <Link className="btn ghost sm" href={`/messages/new?to=${p.id}`} aria-label={`Message ${p.name}`}><Icon name="send" size={16} />Message</Link>}
            </li>
          ))}
        </ul>
      )}
      {people.length >= 120 && <p className="small muted">Showing the first 120. Search to find someone else.</p>}
    </div>
  );
}
