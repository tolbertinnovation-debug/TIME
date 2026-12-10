"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons";

type Contact = { id: string; name: string; detail: string };

// Choose people by typing part of a name, role or student number. The chosen people are sent with the form.
export function PeoplePicker({ contacts, initial }: { contacts: Contact[]; initial: string[] }) {
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<string[]>(() => initial.filter((id) => contacts.some((c) => c.id === id)));
  const byId = useMemo(() => new Map(contacts.map((c) => [c.id, c])), [contacts]);
  const q = query.trim().toLowerCase();
  const matches = contacts.filter((c) => !q || `${c.name} ${c.detail}`.toLowerCase().includes(q)).slice(0, 40);
  const toggle = (id: string) => setChosen((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  return (
    <div className="picker">
      {chosen.map((id) => <input key={id} type="hidden" name="to" value={id} />)}
      {chosen.length > 0 && (
        <ul className="chips" aria-label="Chosen people">
          {chosen.map((id) => (
            <li key={id}><span>{byId.get(id)?.name}</span><button type="button" onClick={() => toggle(id)} aria-label={`Remove ${byId.get(id)?.name}`}><Icon name="close" size={14} /></button></li>
          ))}
        </ul>
      )}
      <label className="skip" htmlFor="people-search">Find a person</label>
      <input id="people-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={contacts.length ? "Type a name, role or student number" : "There is nobody you can write to yet"} autoComplete="off" disabled={!contacts.length} />
      {contacts.length > 0 && (
        <ul className="picker-list" aria-label="People">
          {matches.map((c) => (
            <li key={c.id}>
              <label className="check">
                <input type="checkbox" checked={chosen.includes(c.id)} onChange={() => toggle(c.id)} />
                <span><strong>{c.name}</strong> <small className="muted">{c.detail}</small></span>
              </label>
            </li>
          ))}
          {matches.length === 0 && <li className="muted small">Nobody matches “{query}”.</li>}
        </ul>
      )}
    </div>
  );
}

// Keeps an open conversation current: new messages appear without reloading, and it opens at the latest one.
export function LiveThread({ count, children }: { count: number; children: React.ReactNode }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [count]);
  useEffect(() => {
    // The first refresh updates the unread counts in the menu; then it checks every 15 seconds while the page is in view.
    router.refresh();
    const timer = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 15_000);
    return () => clearInterval(timer);
  }, [router]);
  return <div className="thread" ref={box} role="log" aria-live="polite" aria-label="Messages">{children}</div>;
}
