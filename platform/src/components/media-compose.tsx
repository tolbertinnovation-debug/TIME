"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { OldApp, RecordingBar, shrink, useRecorder } from "@/components/recorder";
import { VoicePlayer } from "@/components/voice-player";
import { VOICE_SECONDS, type MediaKind } from "@/lib/chat-media";

export type MediaTarget = { target: "conversation" | "person" | "class" | "community"; to?: string; replyTo?: string };
type Draft = { kind: MediaKind; blob: Blob; url: string; seconds: number; wave: string };

// The photo and microphone buttons beside the message box. What was picked or recorded is shown
// first, to send or throw away.
export function MediaButtons({ where, onSent }: { where: MediaTarget; onSent: (result: { conversationId?: string }) => void }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (draft) URL.revokeObjectURL(draft.url); }, [draft]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setProblem(null);
    try {
      const blob = await shrink(file);
      setDraft({ kind: "photo", blob, url: URL.createObjectURL(blob), seconds: 0, wave: "" });
    } catch {
      setProblem("That photo could not be opened. Try another one.");
    }
  }

  const { recording, record, stop } = useRecorder({
    limit: VOICE_SECONDS,
    onStart: () => { setProblem(null); setDraft(null); },
    // Sent at once, or kept to listen to first. If sending fails it stays here to try again.
    onNote: (note, then) => { setDraft(note); if (then === "send") void send(note); },
    onProblem: setProblem,
  });

  async function send(what: Draft | null) {
    if (!what || sending) return;
    setSending(true);
    setProblem(null);
    const form = new FormData();
    Object.entries({ kind: what.kind, target: where.target, to: where.to ?? "", replyTo: where.replyTo ?? "", seconds: String(what.seconds), wave: what.wave }).forEach(([k, v]) => form.set(k, v));
    form.set("file", what.blob, what.kind === "photo" ? "photo.jpg" : "voice");
    try {
      const res = await fetch("/api/chat-media", { method: "POST", body: form });
      const result: { ok: boolean; error?: string; conversationId?: string } = await res.json();
      if (result.ok) { setDraft(null); onSent(result); }
      else setProblem(result.error ?? "It could not be sent.");
    } catch {
      setProblem("No connection. Photos and voice notes need data: try again when it is back.");
    }
    setSending(false);
  }

  return (
    <>
      <input ref={picker} type="file" accept="image/*" className="file-hidden" tabIndex={-1} aria-label="Choose a photo" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      <button type="button" className="media-btn" title="Send a photo" aria-label="Send a photo" onClick={() => picker.current?.click()}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8a2 2 0 0 1 2-2h1.5L9 4h6l1.5 2H18a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" /><circle cx="12" cy="12.5" r="3.5" /></svg>
      </button>
      <button type="button" className="media-btn mic-btn" title="Record a voice note" aria-label="Record a voice note" onClick={record} disabled={recording !== null || sending}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
      </button>
      {recording && (
        <RecordingBar recording={recording} stop={stop} send="Send the voice note" />
      )}
      {(draft || problem) && (
        <div className="media-tray">
          {draft && (
            <>
              {draft.kind === "photo"
                ? <img className="media-preview" src={draft.url} alt="The photo to send" />
                : <div className="media-listen"><VoicePlayer src={draft.url} seconds={draft.seconds} wave={draft.wave} /></div>}
              <div className="media-row">
                <span className="grow" />
                <button type="button" className="btn ghost sm" onClick={() => { setDraft(null); setProblem(null); }} disabled={sending}>Cancel</button>
                <button type="button" className="btn sm media-send" onClick={() => send(draft)} disabled={sending}><Icon name="send" size={16} />{sending ? "Sending…" : draft.kind === "photo" ? "Send photo" : "Send voice note"}</button>
              </div>
            </>
          )}
          {problem && (
            <div className="media-row" role="alert">
              <p className="grow small media-problem">{problem === "old-app" ? <OldApp /> : problem}</p>
              {!draft && <button type="button" className="btn ghost sm" onClick={() => setProblem(null)}>OK</button>}
            </div>
          )}
        </div>
      )}
    </>
  );
}
