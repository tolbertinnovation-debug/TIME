"use client";

import { useRef, useState } from "react";
import { clockOf, WAVE_BARS } from "@/lib/chat-media";

const SPEEDS = [1, 1.5, 2];
const SPEED_KEY = "time-voice-speed";

// Notes recorded before waves were kept get a steady pattern of their own.
const patternFor = (seed: string) => Array.from({ length: WAVE_BARS }, (_, i) => 2 + ((seed.charCodeAt(i % seed.length) * (i + 3)) % 6)).join("");

// A voice note: play or pause, its sound wave to tap or slide along, and how fast to hear it.
export function VoicePlayer({ src, seconds, wave }: { src: string; seconds: number; wave: string | null }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [failed, setFailed] = useState(false);
  const bars = wave || patternFor(src);
  const total = Math.max(1, seconds);

  const savedSpeed = () => {
    try { return Number(localStorage.getItem(SPEED_KEY)) || 1; } catch { return 1; }
  };

  function toggle() {
    const el = audio.current!;
    if (!el.paused) return el.pause();
    // One voice at a time.
    document.querySelectorAll("audio").forEach((other) => other !== el && other.pause());
    const rate = SPEEDS.includes(savedSpeed()) ? savedSpeed() : 1;
    setSpeed(rate);
    el.defaultPlaybackRate = el.playbackRate = rate;
    el.play().then(() => setFailed(false), () => setFailed(true));
  }

  function faster() {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(next);
    audio.current!.defaultPlaybackRate = audio.current!.playbackRate = next;
    try { localStorage.setItem(SPEED_KEY, String(next)); } catch { /* private browsing */ }
  }

  function seek(to: number) {
    const el = audio.current!;
    setAt(to);
    if (el.readyState > 0) el.currentTime = to;
    else {
      el.addEventListener("loadedmetadata", () => { el.currentTime = to; }, { once: true });
      el.load();
    }
  }

  return (
    <span className="att-voice">
      <button type="button" className="att-play" onClick={toggle} aria-label={playing ? "Pause" : "Play the voice message"}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">{playing ? <path d="M7 5h4v14H7zM13 5h4v14h-4z" /> : <path d="M8 5l11 7-11 7z" />}</svg>
      </button>
      <span className="att-main">
        <span className="att-wave">
          {[...bars].map((level, i) => <i key={i} className={at > 0 && i / bars.length < at / total ? "heard" : undefined} style={{ height: `${18 + Number(level) * 9}%` }} />)}
          <input type="range" min={0} max={total} step={0.1} value={Math.min(at, total)} onChange={(e) => seek(Number(e.target.value))} aria-label="Position in the voice message" />
        </span>
        <span className="att-time">{failed ? "Cannot play" : clockOf(playing || at ? at : seconds)}</span>
      </span>
      {(playing || at > 0) && <button type="button" className="att-speed" onClick={faster} aria-label={`Speed ${speed} times. Change speed`}>{speed}×</button>}
      <audio ref={audio} src={src} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setAt(0)} onTimeUpdate={(e) => { if (!e.currentTarget.paused) setAt(e.currentTarget.currentTime); }} onError={() => setFailed(true)} />
    </span>
  );
}
