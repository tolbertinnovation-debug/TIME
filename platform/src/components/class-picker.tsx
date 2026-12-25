"use client";

// Choosing a class to apply to: type part of a course's name and tap the class. The whole list is
// long, so only a few are shown until something is typed.
import { useState } from "react";
import { wordsMatch } from "@/lib/catalogue-rules";

export type PickClass = { id: string; title: string; program: string; detail: string };
const SHOWN = 8;

export function ClassPicker({ classes, chosen, hint, what = "course" }: { classes: PickClass[]; chosen?: string; hint: string; what?: string }) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState(chosen ?? "");
  const [all, setAll] = useState(false);
  const found = classes.filter((c) => wordsMatch(`${c.title} ${c.program} ${c.detail}`, q));
  const listed = all ? found : found.slice(0, SHOWN);
  // The class already chosen stays in view, whatever is typed next.
  const mine = classes.find((c) => c.id === picked);
  const shown = mine && !listed.includes(mine) ? [mine, ...listed] : mine && !q ? [mine, ...listed.filter((c) => c !== mine)] : listed;
  return (
    <div className="stack class-picker" style={{ gap: 12 }}>
      <div className="field">
        <label htmlFor="class-search">Search for {what === "course" ? "your course" : "a class"}</label>
        <input id="class-search" type="search" value={q} autoComplete="off" placeholder="e.g. QuickBooks, biology, Saturday" aria-describedby="class-count"
          onChange={(e) => { setQ(e.target.value); setAll(false); }}
          // Enter searches; it must not send the application.
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
      </div>
      <p className="small muted" role="status" id="class-count">
        {found.length === 0 ? `No ${what === "course" ? "open " : ""}class matches. Try another word.` : `${found.length} ${found.length === 1 ? "class" : "classes"}${q.trim() ? " found" : what === "course" ? " open" : ""}. Tap the one you want.`}
      </p>
      <fieldset className="pick-list">
        <legend className="skip">Class</legend>
        {shown.map((c) => (
          <label key={c.id}>
            <input type="radio" name="classId" value={c.id} required checked={picked === c.id} onChange={() => setPicked(c.id)} />
            <span><strong>{c.title}</strong><span className="small muted">{c.detail}</span><span className="small muted">{c.program}</span></span>
          </label>
        ))}
      </fieldset>
      {!all && found.length > listed.length && <div><button type="button" className="btn ghost sm" onClick={() => setAll(true)}>Show all {found.length} classes</button></div>}
      <span className="hint small muted">{hint}</span>
    </div>
  );
}
