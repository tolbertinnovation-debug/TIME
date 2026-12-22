"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/avatar";
import { Icon, type IconName } from "@/components/icons";
import { Online } from "@/components/online";

export type ChatRow = {
  key: string; href: string; name: string; preview: string; unread: number; group: boolean;
  time: string; iso: string; photo: string | null; icon?: IconName; community?: boolean; online?: boolean; seen?: string;
};
export type Person = { id: string; name: string; detail: string; photo: string | null; href: string; online: boolean; seen: string };

const SHOWN = 60;
type Filter = "all" | "unread" | "groups";

// Messages, laid out like the chat apps people know: a search box, the people you can write to as
// round photos, then every chat with the newest first.
export function Inbox({ chats, people, empty }: { chats: ChatRow[]; people: Person[]; empty: string }) {
  const router = useRouter();
  const [view, setView] = useState<"chats" | "people">("chats");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === "visible" && navigator.onLine) router.refresh(); }, 20_000);
    return () => clearInterval(timer);
  }, [router]);

  const rows = chats.filter((c) => (filter === "all" || (filter === "unread" ? c.unread > 0 : c.group)) && (!q || c.name.toLowerCase().includes(q)));
  // Those active now come first.
  const found = people.filter((p) => !q || `${p.name} ${p.detail}`.toLowerCase().includes(q)).sort((a, b) => Number(b.online) - Number(a.online));
  const active = people.filter((p) => p.online).length;
  // The people already chatted with come first in the row of photos.
  const recent = chats.map((c) => people.find((p) => p.href === c.href)).filter((p): p is Person => Boolean(p));
  const strip = [...recent, ...people.filter((p) => !recent.includes(p))].sort((a, b) => Number(b.online) - Number(a.online)).slice(0, 20);

  return (
    <div className="stack">
      <div className="segmented" role="group" aria-label="Show">
        <button type="button" aria-pressed={view === "chats"} onClick={() => setView("chats")}><Icon name="chat" size={18} />Chats</button>
        <button type="button" aria-pressed={view === "people"} onClick={() => setView("people")}><Icon name="users" size={18} />People{active > 0 && <span className="online-count">{active} online</span>}</button>
      </div>
      <div className="input-icon">
        <Icon name="search" size={18} />
        <label className="skip" htmlFor="chat-search">{view === "chats" ? "Search chats" : "Search people"}</label>
        <input id="chat-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={view === "chats" ? "Search chats" : "Search by name"} autoComplete="off" />
      </div>
      {view === "chats" ? (
        <>
          {!q && strip.length > 0 && (
            <ul className="faces" aria-label="Start a chat">
              {strip.map((p) => (
                <li key={p.id}><Link href={p.href}><Online online={p.online} seen={p.seen}><Avatar name={p.name} photo={p.photo} size={58} /></Online><span className="face-name">{p.name.split(" ")[0]}</span></Link></li>
              ))}
            </ul>
          )}
          <div className="pills" role="group" aria-label="Filter chats">
            {(["all", "unread", "groups"] as const).map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === "all" ? "All" : f === "unread" ? "Unread" : "Groups"}</button>
            ))}
          </div>
          {rows.length > 0 ? (
            <ul className="inbox" aria-label="Conversations">
              {rows.map((c) => (
                <li key={c.key} className={c.unread ? "unread" : undefined}>
                  <Link href={c.href}>
                    {c.icon ? <span className={`avatar group ${c.community ? "community" : ""}`} aria-hidden="true"><Icon name={c.icon} size={24} /></span> : <Online online={c.online} seen={c.seen}><Avatar name={c.name} photo={c.photo} className="avatar" /></Online>}
                    <span className="inbox-text">
                      <span className="inbox-top"><strong>{c.name}</strong>{c.time && <time className="small muted" dateTime={c.iso}>{c.time}</time>}</span>
                      <span className="inbox-last small">{c.preview}</span>
                    </span>
                    {c.unread > 0 && <span className="count">{c.unread > 99 ? "99+" : c.unread}<span className="skip"> unread</span></span>}
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="card muted">{q ? `No chat matches “${query}”.` : filter === "unread" ? "You have read everything." : empty}</p>}
          {!chats.some((c) => !c.group) && !q && filter === "all" && <p className="muted small">{empty}</p>}
        </>
      ) : found.length > 0 ? (
        <>
          <ul className="inbox people-list" aria-label="People">
            {found.slice(0, SHOWN).map((p) => (
              <li key={p.id}>
                <Link href={p.href}>
                  <Online online={p.online} seen={p.seen}><Avatar name={p.name} photo={p.photo} className="avatar" /></Online>
                  <span className="inbox-text"><strong>{p.name}</strong><span className="inbox-last small">{p.seen && <span className={p.online ? "presence-text now" : "presence-text"}>{p.seen} · </span>}{p.detail}</span></span>
                  <span className="person-chat" aria-hidden="true"><Icon name="chat" size={18} /></span>
                </Link>
              </li>
            ))}
          </ul>
          {found.length > SHOWN && <p className="muted small">Showing {SHOWN} of {found.length}. Type a name to find someone else.</p>}
        </>
      ) : <p className="card muted">{q ? `Nobody matches “${query}”.` : "There is nobody you can write to yet."}</p>}
    </div>
  );
}
