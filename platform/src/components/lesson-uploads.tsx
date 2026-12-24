"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { OldApp, RecordingBar, shrink, useRecorder } from "@/components/recorder";
import { clockOf } from "@/lib/chat-media";
import { DOCUMENT_ACCEPT, FILES_PER_LESSON, KIND_LABEL, lessonFileUrl, MAX_SIZE, PART, partsOf, RECORDING_SECONDS, sizeOf, type LessonFileKind, type LessonFileRef } from "@/lib/lesson-media";

type Item = LessonFileRef & { key: string; done: number };
const LOST = "The connection was lost. Please add the file again.";

async function ask(url: string, init: RequestInit): Promise<{ id?: string; ready?: boolean }> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? LOST), { told: true });
  return data;
}

// The files being added to a lesson. Each is sent as soon as it is chosen, a part at a time.
export function useLessonUploads(initial: LessonFileRef[] = []) {
  const [items, setItems] = useState<Item[]>(() => initial.map((f) => ({ ...f, key: f.id, done: 1 })));
  const [problem, setProblem] = useState<string | null>(null);
  const kept = useRef(new Set(initial.map((f) => f.id)));
  const gone = useRef(new Set<string>());
  const count = useRef(initial.length);

  async function add(kind: LessonFileKind, source: Blob, name: string, extra: { seconds?: number; wave?: string } = {}) {
    setProblem(null);
    if (count.current >= FILES_PER_LESSON) return setProblem(`A lesson can have up to ${FILES_PER_LESSON} files.`);
    const key = crypto.randomUUID();
    count.current++;
    const drop = () => { count.current--; setItems((list) => list.filter((i) => i.key !== key)); };
    try {
      let file = source;
      if (kind === "photo") {
        file = await shrink(source as File).catch(() => { throw Object.assign(new Error("That photo could not be opened. Try another one."), { told: true }); });
        name = `${name.replace(/\.\w+$/, "")}.jpg`;
      }
      if (file.size > MAX_SIZE[kind]) throw Object.assign(new Error(`That ${KIND_LABEL[kind].toLowerCase()} is ${sizeOf(file.size)}. The most is ${sizeOf(MAX_SIZE[kind])}.${kind === "video" ? " Put longer videos on YouTube and paste the link in the lesson." : ""}`), { told: true });
      const seconds = extra.seconds ?? 0, wave = extra.wave ?? "";
      setItems((list) => [...list, { key, id: "", kind, name, size: file.size, seconds, wave, done: 0 }]);
      const { id } = await ask("/api/lesson-file", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, name, size: file.size, seconds, wave }) });
      const parts = partsOf(file.size);
      for (let n = 0; n < parts; n++) {
        if (gone.current.has(key)) { void fetch(lessonFileUrl(id!), { method: "DELETE" }).catch(() => {}); return; }
        const send = () => ask(`${lessonFileUrl(id!)}?n=${n}`, { method: "PUT", body: file.slice(n * PART, (n + 1) * PART) });
        // Mobile connections drop: each part gets a second chance.
        await send().catch(async (e) => { if (e.told) throw e; await new Promise((r) => setTimeout(r, 2000)); return send(); });
        setItems((list) => list.map((i) => (i.key === key ? { ...i, done: (n + 1) / parts, id: n + 1 === parts ? id! : "" } : i)));
      }
    } catch (e) {
      if (gone.current.has(key)) return;
      drop();
      setProblem((e as { told?: boolean }).told ? (e as Error).message : LOST);
    }
  }

  function remove(item: Item) {
    gone.current.add(item.key);
    count.current--;
    setItems((list) => list.filter((i) => i.key !== item.key));
    // A file already in the lesson goes only when the lesson is saved.
    if (item.id && !kept.current.has(item.id)) void fetch(lessonFileUrl(item.id), { method: "DELETE" }).catch(() => {});
  }

  // Hands the files on, and starts again with none.
  function take(): LessonFileRef[] {
    const files = items.map(({ id, kind, name, size, seconds, wave }) => ({ id, kind, name, size, seconds, wave }));
    count.current = 0;
    setItems([]);
    setProblem(null);
    return files;
  }

  return { items, problem, setProblem, add, remove, take, sending: items.some((i) => !i.id) };
}
type Uploads = ReturnType<typeof useLessonUploads>;

const ICON: Record<LessonFileKind, React.ReactNode> = {
  photo: <><path d="M4 8a2 2 0 0 1 2-2h1.5L9 4h6l1.5 2H18a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" /><circle cx="12" cy="12.5" r="3.5" /></>,
  document: <path d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6" />,
  video: <path d="M4 6h11v12H4zM15 10l5-3v10l-5-3" />,
  voice: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
};
export const KindIcon = ({ kind }: { kind: LessonFileKind }) => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICON[kind]}</svg>;
const ACCEPT = { photo: "image/*", document: DOCUMENT_ACCEPT, video: "video/*" } as const;

// The buttons that add a photo, document, video or recording.
export function AddFiles({ uploads, onChosen }: { uploads: Uploads; onChosen?: () => void }) {
  const pickers = useRef<Partial<Record<LessonFileKind, HTMLInputElement | null>>>({});
  const { recording, record, stop } = useRecorder({
    limit: RECORDING_SECONDS,
    onStart: () => uploads.setProblem(null),
    onNote: (note) => {
      URL.revokeObjectURL(note.url);
      void uploads.add("voice", note.blob, "Recording", { seconds: note.seconds, wave: note.wave });
      onChosen?.();
    },
    onProblem: uploads.setProblem,
  });
  return (
    <div className="add-files" role="group" aria-label="Add files to the lesson">
      {(["photo", "document", "video"] as const).map((kind) => (
        <span key={kind}>
          <input ref={(el) => { pickers.current[kind] = el; }} type="file" className="file-hidden" tabIndex={-1} accept={ACCEPT[kind]} aria-label={`Choose a ${kind}`} multiple={kind !== "video"}
            onChange={(e) => { for (const f of e.target.files ?? []) void uploads.add(kind, f, f.name); e.target.value = ""; onChosen?.(); }} />
          <button type="button" onClick={() => pickers.current[kind]?.click()}><KindIcon kind={kind} />{KIND_LABEL[kind]}</button>
        </span>
      ))}
      <button type="button" onClick={record} disabled={recording !== null}><KindIcon kind="voice" />Record voice</button>
      {recording && <RecordingBar recording={recording} stop={(next) => stop(next)} send="Add the recording" />}
    </div>
  );
}

// What has been added so far, with how much of it has been sent.
export function AddedFiles({ uploads }: { uploads: Uploads }) {
  const { items, problem } = uploads;
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => { list.current?.lastElementChild?.scrollIntoView({ block: "nearest" }); }, [items.length]);
  return (
    <>
      {items.length > 0 && (
        <ul className="added-files" ref={list} aria-label="Files added">
          {items.map((i) => (
            <li key={i.key}>
              {i.kind === "photo" && i.id ? <img src={lessonFileUrl(i.id)} alt="" width={36} height={36} /> : <KindIcon kind={i.kind} />}
              <span className="grow"><strong>{i.name}</strong><span className="small muted" role="status">{i.id ? (i.kind === "voice" ? clockOf(i.seconds ?? 0) : sizeOf(i.size)) : `Sending… ${Math.round(i.done * 100)}%`}</span></span>
              <button type="button" onClick={() => uploads.remove(i)} aria-label={`Remove ${i.name}`}><Icon name="close" size={16} /></button>
            </li>
          ))}
        </ul>
      )}
      {problem && <p className="notice error" role="alert">{problem === "old-app" ? <OldApp /> : problem}</p>}
    </>
  );
}

// The files part of the lesson form.
export function LessonFileField({ files }: { files: LessonFileRef[] }) {
  const uploads = useLessonUploads(files);
  return (
    <fieldset className="field lesson-file-field">
      <legend>Photos, documents, videos and recordings <span className="muted">(optional)</span></legend>
      <AddFiles uploads={uploads} />
      <AddedFiles uploads={uploads} />
      <span className="hint">PDF, Word, PowerPoint and Excel up to 10 MB. Videos up to 25 MB, about a minute from a phone: put longer ones on YouTube. Recordings up to 10 minutes. {uploads.sending ? "Wait until the files are sent before you save." : ""}</span>
      <input type="hidden" name="files" value={uploads.items.map((i) => i.id).filter(Boolean).join(",")} />
    </fieldset>
  );
}
