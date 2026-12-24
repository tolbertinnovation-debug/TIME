"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { prepareTask, runTask, type TaskResult } from "@/app/assistant-task-actions";
import { Icon } from "@/components/icons";
import { KindIcon } from "@/components/lesson-uploads";
import type { TaskAsk } from "@/lib/assistant-tasks";
import type { LessonFileRef } from "@/lib/lesson-media";
import type { Prepared, TaskForm } from "@/lib/assistant-task-forms";

const LOST = "The connection was lost. Please try again.";

function Form({ form, files, onRun, onSkip }: { form: TaskForm; files: LessonFileRef[]; onRun: (values: Record<string, string>) => Promise<string | null>; onSkip: () => void }) {
  const id = useId();
  const box = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { box.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, []);
  const [problem, setProblem] = useState<string | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const values = Object.fromEntries([...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v)]));
    setBusy(true);
    setProblem(null);
    setProblem(await onRun(values));
    setBusy(false);
  }
  return (
    <form ref={box} className="sa-task" onSubmit={submit} aria-label={form.title}>
      <h3><Icon name="pen" size={16} />{form.title}</h3>
      {form.note && <p className="sa-task-note">{form.note}</p>}
      {form.fields.map((f) => {
        const props = { id: `${id}-${f.name}`, name: f.name, required: !f.optional, defaultValue: f.value };
        return (
          <div className="field" key={f.name}>
            <label htmlFor={props.id}>{f.label}{f.optional && <span className="muted"> (optional)</span>}</label>
            {f.type === "select" ? (
              <select {...props}><option value="" disabled={!f.optional}>{f.optional ? "None" : "Choose…"}</option>{f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
            ) : f.type === "textarea" ? <textarea {...props} maxLength={f.max} rows={6} /> : <input {...props} type={f.type} maxLength={f.max} />}
          </div>
        );
      })}
      {files.length > 0 && (
        <ul className="added-files" aria-label="Files for this lesson">
          {files.map((f) => <li key={f.id}><KindIcon kind={f.kind} /><strong className="grow">{f.name}</strong></li>)}
        </ul>
      )}
      <input type="hidden" name="files" value={files.map((f) => f.id).join(",")} />
      {problem && <p className="notice error" role="alert">{problem}</p>}
      <div className="row">
        <button className="btn sm" type="submit" disabled={busy}>{busy ? "Working…" : form.button}</button>
        <button className="btn ghost sm" type="button" onClick={onSkip} disabled={busy}>Cancel</button>
      </div>
    </form>
  );
}

type Done = { title: string; result: TaskResult | null };

// The tasks from one request, one after the other: each form opens when the one before it is finished.
export function AssistantTasks({ tasks, files, onOpen }: { tasks: TaskAsk[]; files: LessonFileRef[]; onOpen: () => void }) {
  const router = useRouter();
  // The files go to the first task about a lesson.
  const [queue, setQueue] = useState<(TaskAsk & { asked?: boolean; files?: LessonFileRef[] })[]>(() => {
    const at = tasks.findIndex((t) => t.kind === "write_lesson" || t.kind === "add_to_lesson");
    return tasks.map((t, i) => (i === at && files.length ? { ...t, args: { ...t.args, files: files.map((f) => f.id).join(",") }, files } : t));
  });
  const [ready, setReady] = useState<Prepared | null>(null);
  const [done, setDone] = useState<Done[]>([]);
  const current = queue[0];

  useEffect(() => {
    if (!current) return;
    let stopped = false;
    prepareTask(current.kind, current.args)
      .catch((): Prepared => ({ problem: LOST }))
      .then((p) => {
        if (stopped) return;
        // Something must be done first: put it in front, once.
        if ("needs" in p && p.needs && !current.asked) setQueue((q) => [p.needs!, { ...current, asked: true }, ...q.slice(1)]);
        else setReady(p);
      });
    return () => { stopped = true; };
  }, [current]);

  const next = (entry: Done) => { setDone((d) => [...d, entry]); setReady(null); setQueue((q) => q.slice(1)); };

  return (
    <div className="sa-tasks">
      {done.map((d, i) => (
        <div className={`sa-task done${d.result && "ok" in d.result ? "" : " skipped"}`} key={i} role="status">
          <h3><Icon name={d.result && "ok" in d.result ? "check" : "close"} size={16} />{d.title}</h3>
          <p>{!d.result ? "Cancelled. Nothing was changed." : "ok" in d.result ? d.result.ok : d.result.error}</p>
          {d.result && "ok" in d.result && d.result.href && <Link className="sa-tool" href={d.result.href} onClick={onOpen}>Open it</Link>}
        </div>
      ))}
      {current && !ready && <p className="sa-task-note" role="status">Preparing the form…</p>}
      {current && ready && ("problem" in ready
        ? <div className="sa-task skipped"><p>{ready.problem}</p><div className="row"><button type="button" className="btn ghost sm" onClick={() => next({ title: "Not done", result: { error: ready.problem } })}>OK</button></div></div>
        : (
          <Form
            key={`${done.length}-${current.kind}`} form={ready.form} files={current.files ?? []} onSkip={() => next({ title: ready.form.title, result: null })}
            onRun={async (values) => {
              const result = await runTask(current.kind, values).catch((): TaskResult => ({ error: LOST }));
              if ("error" in result) return result.error;
              next({ title: ready.form.title, result });
              router.refresh();
              return null;
            }}
          />
        ))}
      {queue.length > 1 && <p className="sa-task-note">Then {queue.length - 1} more {queue.length === 2 ? "step" : "steps"}.</p>}
    </div>
  );
}
