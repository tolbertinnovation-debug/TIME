"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { askStaffAssistant, type AssistantReply } from "@/app/assistant-actions";
import { AssistantTasks } from "@/components/assistant-task";
import { AddedFiles, AddFiles, KindIcon, useLessonUploads } from "@/components/lesson-uploads";
import { TASKS, tasksFor, type TaskAsk, type TaskKind } from "@/lib/assistant-tasks";
import type { Role } from "@/lib/permissions";
import type { LessonFileRef } from "@/lib/lesson-media";
import { Icon } from "@/components/icons";

type Turn = { role: "user" | "assistant"; text: string; error?: boolean; tasks?: TaskAsk[]; files?: LessonFileRef[]; menu?: boolean };
// "What can you do?", asked in a few ways.
const MENU = /^(?:what (?:can|do) you do|what are you able to do|help|menu|tasks?|what (?:tasks )?can you help(?: me)? with)\W*$/i;
// An answer that says no: the list of tasks is offered with it.
const SAID_NO = /\bI (?:cannot|can't|can not|am unable|am not able)\b/i;

const PROBLEM: Record<Exclude<AssistantReply, { answer: string }>["reason"], string> = {
  off: "The assistant is not switched on yet. Please ask a system administrator.",
  busy: "You have asked a lot in a short time, or the assistant is busy. Please try again in a few minutes.",
  unavailable: "The assistant could not answer just now. Please try again in a moment.",
  invalid: "Please make your question a little shorter and try again.",
  "signed-out": "Your session has ended. Please sign in again.",
};

// What the waiting bubble says as the wait grows.
const WAITING = [[0, "Thinking…"], [5000, "Looking at your work…"], [12000, "Writing your answer…"], [22000, "Almost there…"]] as const;

function Waiting() {
  const [text, setText] = useState<string>(WAITING[0][1]);
  useEffect(() => {
    const timers = WAITING.slice(1).map(([at, t]) => setTimeout(() => setText(t), at));
    return () => timers.forEach(clearTimeout);
  }, []);
  return (
    <div className="sa-msg sa-wait" role="status">
      <span className="chat-dots" aria-hidden="true"><span /><span /><span /></span>
      <span>{text}</span>
    </div>
  );
}

function Answer({ text, onSend, onMenu }: { text: string; onSend: () => void; onMenu: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* copying is not allowed here */ }
  };
  return (
    <div className="sa-msg bot">
      <p>{text}</p>
      <div className="sa-tools">
        <button type="button" className="sa-tool" onClick={copy}><Icon name="copy" size={15} />{copied ? "Copied" : "Copy"}</button>
        <Link className="sa-tool" href={`/messages/new?body=${encodeURIComponent(text)}`} onClick={onSend}><Icon name="send" size={15} />Send as a message</Link>
        {SAID_NO.test(text) && <button type="button" className="sa-tool" onClick={onMenu}>See what I can do</button>}
      </div>
    </div>
  );
}

export function StaffAssistant({ firstName, role, suggestions, canAddFiles }: { firstName: string; role: Role; suggestions: string[]; canAddFiles: boolean }) {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);
  const uploads = useLessonUploads();
  const input = useRef<HTMLTextAreaElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" }); }, [turns, busy]);

  const close = () => { setOpen(false); launcher.current?.focus(); };

  const showMenu = (said = "What can you do?") => { setDraft(""); setTurns((list) => [...list, { role: "user", text: said }, { role: "assistant", text: "I can prepare any of these for you. Choose one, or type it in your own words.", menu: true }]); };
  // Chosen from the list: an empty form, with no wait.
  const start = (kind: TaskKind) => setTurns((list) => [...list, { role: "user", text: TASKS[kind].title }, { role: "assistant", text: "Fill in the details, then press the button.", tasks: [{ kind, args: {} }] }]);

  async function ask(question: string) {
    if (MENU.test(question.trim()) && !uploads.items.length) return showMenu(question.trim());
    const q = question.trim() || (uploads.items.length ? "Make a lesson with these files" : "");
    if (q.length < 2 || busy || uploads.sending) return;
    const files = uploads.take();
    setAdding(false);
    const history = turns.filter((t) => !t.error).slice(-8).map(({ role, text, tasks }) => ({ role, text: `${text}${tasks ? ` (Forms opened: ${tasks.map((t) => TASKS[t.kind].title).join(", ")})` : ""}`.slice(0, 2000) }));
    setTurns((list) => [...list, { role: "user", text: q, files }]);
    setDraft("");
    setBusy(true);
    // With a form to check, the keyboard stays away.
    let forms = false;
    try {
      const reply = await askStaffAssistant({ question: q.slice(0, 1500), history, attached: files.map((f) => f.kind) });
      forms = "tasks" in reply && Boolean(reply.tasks?.length);
      setTurns((list) => [...list, "answer" in reply ? { role: "assistant", text: reply.answer, tasks: reply.tasks } : { role: "assistant", text: PROBLEM[reply.reason], error: true }]);
    } catch {
      setTurns((list) => [...list, { role: "assistant", text: PROBLEM.unavailable, error: true }]);
    } finally {
      setBusy(false);
      if (forms) input.current?.blur(); else input.current?.focus();
    }
  }

  return (
    <div className="sa no-print">
      {open && (
        <section className="sa-panel" id="staff-assistant" role="dialog" aria-modal="false" aria-labelledby="sa-title" onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
          <header className="sa-head">
            <img className="sa-badge" src="/grandpa-ai.webp" alt="" width={44} height={44} />
            <div>
              <h2 id="sa-title">TIME Assistant</h2>
              <p>By Grandpa AI</p>
            </div>
            {turns.length > 0 && <button type="button" className="sa-icon" onClick={() => setTurns([])} disabled={busy}>New chat</button>}
            <button type="button" className="sa-icon" onClick={close} aria-label="Close the assistant"><Icon name="close" size={18} /></button>
          </header>
          <div className="sa-log" ref={log} role="log" aria-live="polite">
            <div className="sa-hero">
              <img src="/grandpa-ai.webp" alt="" width={88} height={88} />
              <strong>Grandpa AI</strong>
              <span>AI chatbot · your TIME helper</span>
            </div>
            <div className="sa-msg bot">
              <p>Hello {firstName}. Tell me what to do and I will prepare it for you to confirm. I can also tell you what is waiting for you, explain how things work and write for you.</p>
            </div>
            {turns.length === 0 && suggestions.length > 0 && (
              <div className="sa-suggest" aria-label="Suggestions">
                <button type="button" className="sa-can" onClick={() => showMenu()}>See what I can do</button>
                {suggestions.map((s) => <button type="button" key={s} onClick={() => ask(s)}>{s}</button>)}
              </div>
            )}
            {turns.map((t, i) => t.role === "user"
              ? <div className="sa-msg me" key={i}><p>{t.text}</p>{t.files?.map((f) => <span className="sa-file" key={f.id}><KindIcon kind={f.kind} />{f.name}</span>)}</div>
              : t.error ? <div className="sa-msg bot sa-error" key={i}>
                  <p>{t.text}</p>
                  {i === turns.length - 1 && <div className="sa-tools"><button type="button" className="sa-tool" disabled={busy} onClick={() => { const last = turns[i - 1]; setTurns(turns.slice(0, i - 1)); void ask(last.text); }}>Try again</button><button type="button" className="sa-tool" onClick={() => showMenu()}>See what I can do</button></div>}
                </div>
              : t.menu ? <div className="sa-msg bot" key={i}><p>{t.text}</p><div className="sa-menu">{tasksFor(role).filter((k) => k !== "add_to_lesson").map((k) => <button type="button" key={k} disabled={busy} onClick={() => start(k)}>{TASKS[k].title}</button>)}</div></div>
              : t.tasks ? <div className="sa-msg bot sa-doing" key={i}><p>{t.text}</p><AssistantTasks tasks={t.tasks} files={turns[i - 1]?.files ?? []} onOpen={() => setOpen(false)} /></div> : <Answer key={i} text={t.text} onMenu={() => showMenu()} onSend={() => setOpen(false)} />)}
            {busy && <Waiting />}
          </div>
          {canAddFiles && (adding || uploads.items.length > 0 || uploads.problem) && (
            <div className="sa-files">
              {adding && <AddFiles uploads={uploads} onChosen={() => setAdding(false)} />}
              <AddedFiles uploads={uploads} />
            </div>
          )}
          <form className="sa-form" onSubmit={(e) => { e.preventDefault(); ask(draft); }}>
            {canAddFiles && <button type="button" className="sa-add" aria-expanded={adding} aria-label="Add a photo, document, video or recording for a lesson" onClick={() => setAdding(!adding)}><Icon name="plus" size={22} /></button>}
            <label className="skip" htmlFor="sa-input">Ask the assistant</label>
            <textarea id="sa-input" ref={input} rows={2} maxLength={1500} value={draft} placeholder={uploads.items.length ? "What is this lesson about?" : "Ask, or tell me what to do…"}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(draft); } }} />
            <button className="btn" type="submit" disabled={busy || uploads.sending || (draft.trim().length < 2 && !uploads.items.length)} aria-label="Send"><Icon name="send" size={18} /></button>
          </form>
          <p className="sa-note">Answers can be wrong: check before you confirm or send. Do not type passwords or students&apos; private details.</p>
        </section>
      )}
      <button type="button" ref={launcher} className="sa-launch" aria-expanded={open} aria-controls="staff-assistant" onClick={() => (open ? close() : setOpen(true))}>
        {open ? <Icon name="close" size={20} /> : <img className="sa-face" src="/grandpa-ai.webp" alt="" width={44} height={44} />}<span>{open ? "Close" : "Assistant"}</span>
      </button>
    </div>
  );
}
