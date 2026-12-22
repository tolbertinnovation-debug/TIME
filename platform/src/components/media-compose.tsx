"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { clockOf, PHOTO_MAX, PHOTO_SIDE, VOICE_SECONDS, type MediaKind } from "@/lib/chat-media";

export type MediaTarget = { target: "conversation" | "person" | "class" | "community"; to?: string; replyTo?: string };
type Draft = { kind: MediaKind; blob: Blob; url: string; seconds: number };

// Makes a photo small on the phone before it is sent: quicker on mobile data, and the picture's
// hidden details (such as where it was taken) are left behind.
async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    for (const [side, quality] of [[PHOTO_SIDE, 0.8], [PHOTO_SIDE, 0.6], [900, 0.6]]) {
      const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const paint = canvas.getContext("2d")!;
      paint.fillStyle = "#fff";
      paint.fillRect(0, 0, canvas.width, canvas.height);
      paint.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
      if (blob && blob.size <= PHOTO_MAX) return blob;
    }
    throw new Error("too large");
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Android app versions before 1.0.4 cannot use the microphone.
const oldApp = () => /TIMELearningApp\/1\.0\.[0-3](\D|$)/.test(navigator.userAgent);

// The photo and microphone buttons beside the message box. What was picked or recorded is shown
// first, to send or throw away.
export function MediaButtons({ where, onSent }: { where: MediaTarget; onSent: (result: { conversationId?: string }) => void }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [recording, setRecording] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const discardRecording = useRef(false);

  useEffect(() => () => { discardRecording.current = true; if (recorder.current?.state === "recording") recorder.current.stop(); }, []);
  useEffect(() => () => { if (draft) URL.revokeObjectURL(draft.url); }, [draft]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setProblem(null);
    try {
      const blob = await shrink(file);
      setDraft({ kind: "photo", blob, url: URL.createObjectURL(blob), seconds: 0 });
    } catch {
      setProblem("That photo could not be opened. Try another one.");
    }
  }

  async function record() {
    setProblem(null);
    setDraft(null);
    if (oldApp()) return setProblem("old-app");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return setProblem("This phone or browser cannot record voice notes.");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return setProblem("To send a voice note, allow TIME Learning to use the microphone.");
    }
    const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 24_000 });
    const chunks: Blob[] = [];
    const started = Date.now();
    discardRecording.current = false;
    const timer = setInterval(() => {
      const seconds = (Date.now() - started) / 1000;
      setRecording(seconds);
      if (seconds >= VOICE_SECONDS && rec.state === "recording") rec.stop();
    }, 250);
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      setRecording(null);
      if (discardRecording.current) return;
      const blob = new Blob(chunks, { type: rec.mimeType });
      const seconds = Math.min(VOICE_SECONDS, Math.max(1, Math.round((Date.now() - started) / 1000)));
      setDraft({ kind: "voice", blob, url: URL.createObjectURL(blob), seconds });
    };
    recorder.current = rec;
    rec.start(1000);
    setRecording(0);
  }

  const stop = (discard: boolean) => { discardRecording.current = discard; if (recorder.current?.state === "recording") recorder.current.stop(); };

  async function send() {
    if (!draft || sending) return;
    setSending(true);
    setProblem(null);
    const form = new FormData();
    Object.entries({ kind: draft.kind, target: where.target, to: where.to ?? "", replyTo: where.replyTo ?? "", seconds: String(draft.seconds) }).forEach(([k, v]) => form.set(k, v));
    form.set("file", draft.blob, draft.kind === "photo" ? "photo.jpg" : "voice");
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
      <button type="button" className="media-btn" title="Record a voice note" aria-label="Record a voice note" onClick={record} disabled={recording !== null}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
      </button>
      {(recording !== null || draft || problem) && (
        <div className="media-tray">
          {recording !== null && (
            <div className="media-row" role="status">
              <span className="rec-dot" aria-hidden="true" />
              <span className="grow">Recording {clockOf(recording)} <span className="muted small">(up to {clockOf(VOICE_SECONDS)})</span></span>
              <button type="button" className="btn ghost sm" onClick={() => stop(true)}>Cancel</button>
              <button type="button" className="btn sm" onClick={() => stop(false)}>Done</button>
            </div>
          )}
          {draft && (
            <>
              {draft.kind === "photo" ? <img className="media-preview" src={draft.url} alt="The photo to send" /> : <audio className="media-listen" src={draft.url} controls aria-label="Listen before sending" />}
              <div className="media-row">
                <span className="grow" />
                <button type="button" className="btn ghost sm" onClick={() => { setDraft(null); setProblem(null); }} disabled={sending}>Cancel</button>
                <button type="button" className="btn sm media-send" onClick={send} disabled={sending}><Icon name="send" size={16} />{sending ? "Sending…" : draft.kind === "photo" ? "Send photo" : "Send voice note"}</button>
              </div>
            </>
          )}
          {problem && (
            <div className="media-row" role="alert">
              <p className="grow small media-problem">{problem === "old-app" ? <>Voice notes need the new app. <a href="https://www.timeliberia.org/app">Get version 1.0.4</a></> : problem}</p>
              {!draft && <button type="button" className="btn ghost sm" onClick={() => setProblem(null)}>OK</button>}
            </div>
          )}
        </div>
      )}
    </>
  );
}
