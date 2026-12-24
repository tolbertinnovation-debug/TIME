"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { clockOf, PHOTO_MAX, PHOTO_SIDE, waveOf } from "@/lib/chat-media";

export type Note = { kind: "voice"; blob: Blob; url: string; seconds: number; wave: string };
// What happens to a recording when it ends.
export type Then = "send" | "listen" | "discard";
const LIVE_BARS = 32;

// Makes a photo small on the phone before it is sent: quicker on mobile data, and the picture's
// hidden details (such as where it was taken) are left behind.
export async function shrink(file: File): Promise<Blob> {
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

// Records a voice note, for chats and for lessons. onProblem may get "old-app": the Android app is too old to record.
export function useRecorder({ limit, onStart, onNote, onProblem }: { limit: number; onStart: () => void; onNote: (note: Note, then: Then) => void; onProblem: (text: string) => void }) {
  const [recording, setRecording] = useState<{ seconds: number; live: number[] } | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const then = useRef<Then>("discard");
  const starting = useRef(false);
  useEffect(() => () => { then.current = "discard"; if (recorder.current?.state === "recording") recorder.current.stop(); }, []);

  async function record() {
    if (starting.current || recording) return;
    onStart();
    if (oldApp()) return onProblem("old-app");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return onProblem("This phone or browser cannot record voice notes.");
    starting.current = true;
    let stream: MediaStream;
    try {
      // Clearer voices: less background noise and echo, and quiet speakers are turned up.
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch {
      starting.current = false;
      return onProblem("To record your voice, allow TIME Learning to use the microphone.");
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
      if (seconds >= limit && rec.state === "recording") { then.current = "listen"; rec.stop(); }
    }, 100);
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      void audio.close();
      setRecording(null);
      if (then.current === "discard") return;
      const lasted = (Date.now() - started) / 1000;
      if (lasted < 0.8) return onProblem("That was too short. Tap the microphone, speak, then tap the green button.");
      const blob = new Blob(chunks, { type: rec.mimeType });
      const note: Note = { kind: "voice", blob, url: URL.createObjectURL(blob), seconds: Math.min(limit, Math.round(lasted) || 1), wave: waveOf(levels) };
      onNote(note, then.current);
    };
    recorder.current = rec;
    rec.start(1000);
    starting.current = false;
    setRecording({ seconds: 0, live: [] });
  }

  const stop = (next: Then) => { then.current = next; if (recorder.current?.state === "recording") recorder.current.stop(); };

  return { recording, record, stop };
}

export function RecordingBar({ recording, stop, send }: { recording: { seconds: number; live: number[] }; stop: (next: Then) => void; send: string }) {
  return (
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
      <button type="button" className="send" title={send} aria-label={send} onClick={() => stop("send")}><Icon name={send.startsWith("Send") ? "send" : "check"} size={20} /></button>
    </div>
  );
}

export const OldApp = () => <>Voice notes need the new app. <a href="https://www.timeliberia.org/app">Get version 1.0.4</a></>;
