"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { VoicePlayer } from "@/components/voice-player";
import { clockOf, PHOTO_MAX, PHOTO_SIDE, VOICE_SECONDS, waveOf, type MediaKind } from "@/lib/chat-media";

export type MediaTarget = { target: "conversation" | "person" | "class" | "community"; to?: string; replyTo?: string };
type Draft = { kind: MediaKind; blob: Blob; url: string; seconds: number; wave: string };
// What happens to a recording when it ends.
type Then = "send" | "listen" | "discard";
const LIVE_BARS = 32;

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
  const [recording, setRecording] = useState<{ seconds: number; live: number[] } | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const then = useRef<Then>("discard");
  const starting = useRef(false);

  useEffect(() => () => { then.current = "discard"; if (recorder.current?.state === "recording") recorder.current.stop(); }, []);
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

  async function record() {
    if (starting.current || recording) return;
    setProblem(null);
    setDraft(null);
    if (oldApp()) return setProblem("old-app");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return setProblem("This phone or browser cannot record voice notes.");
    starting.current = true;
    let stream: MediaStream;
    try {
      // Clearer voices: less background noise and echo, and quiet speakers are turned up.
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch {
      starting.current = false;
      return setProblem("To send a voice note, allow TIME Learning to use the microphone.");
    }
    document.querySelectorAll("audio").forEach((a) => a.pause());
    const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32_000 });

    // How loud the voice is, ten times a second, to draw the sound wave.
    const audio = new AudioContext();
    const ear = audio.createAnalyser();
    ear.fftSize = 1024;
    audio.createMediaStreamSource(stream).connect(ear);
    void audio.resume();
    const heard = new Float32Array(ear.fftSize);
    const levels: number[] = [];

    const chunks: Blob[] = [];
    const started = Date.now();
    then.current = "discard";
    const timer = setInterval(() => {
      ear.getFloatTimeDomainData(heard);
      levels.push(Math.sqrt(heard.reduce((sum, v) => sum + v * v, 0) / heard.length));
      const seconds = (Date.now() - started) / 1000;
      setRecording({ seconds, live: levels.slice(-LIVE_BARS) });
      if (seconds >= VOICE_SECONDS && rec.state === "recording") { then.current = "listen"; rec.stop(); }
    }, 100);
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      void audio.close();
      setRecording(null);
      if (then.current === "discard") return;
      const lasted = (Date.now() - started) / 1000;
      if (lasted < 0.8) return setProblem("That was too short. Tap the microphone, speak, then tap send.");
      const blob = new Blob(chunks, { type: rec.mimeType });
      const note: Draft = { kind: "voice", blob, url: URL.createObjectURL(blob), seconds: Math.min(VOICE_SECONDS, Math.round(lasted) || 1), wave: waveOf(levels) };
      // Sent at once, or kept to listen to first. If sending fails it stays here to try again.
      setDraft(note);
      if (then.current === "send") void send(note);
    };
    recorder.current = rec;
    rec.start(1000);
    starting.current = false;
    setRecording({ seconds: 0, live: [] });
  }

  const stop = (next: Then) => { then.current = next; if (recorder.current?.state === "recording") recorder.current.stop(); };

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
        <div className="rec-bar" role="group" aria-label="Recording a voice note">
          <button type="button" className="rec-tool" title="Delete the recording" aria-label="Delete the recording" onClick={() => stop("discard")}>
            <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V5h6v2M7 7l1 13h8l1-13M10 11v5M14 11v5" /></svg>
          </button>
          <span className="rec-dot" aria-hidden="true" />
          <span className="rec-time" role="timer">{clockOf(recording.seconds)}</span>
          <span className="rec-wave" aria-hidden="true">{recording.live.map((level, i) => <i key={i} style={{ height: `${Math.min(100, 12 + level * 420)}%` }} />)}</span>
          <button type="button" className="rec-tool" title="Stop and listen first" aria-label="Stop and listen first" onClick={() => stop("listen")}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
          </button>
          <button type="button" className="send" title="Send the voice note" aria-label="Send the voice note" onClick={() => stop("send")}><Icon name="send" size={20} /></button>
        </div>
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
              <p className="grow small media-problem">{problem === "old-app" ? <>Voice notes need the new app. <a href="https://www.timeliberia.org/app">Get version 1.0.4</a></> : problem}</p>
              {!draft && <button type="button" className="btn ghost sm" onClick={() => setProblem(null)}>OK</button>}
            </div>
          )}
        </div>
      )}
    </>
  );
}
