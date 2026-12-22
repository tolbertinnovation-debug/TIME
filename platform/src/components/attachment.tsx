"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { clockOf, fileUrl, type ChatFileRef } from "@/lib/chat-media";

// A photo or voice note inside a message.
export function Attachment({ file }: { file: ChatFileRef }) {
  return file.kind === "photo" ? <Photo id={file.id} /> : <Voice id={file.id} seconds={file.seconds ?? 0} />;
}

// Tapping a photo shows it full screen, without leaving the chat.
function Photo({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open]);
  return (
    <>
      <button type="button" className="att-photo" onClick={() => setOpen(true)} aria-label="Open the photo"><img src={fileUrl(id)} alt="Photo" loading="lazy" decoding="async" /></button>
      {open && (
        <div className="att-full" role="dialog" aria-modal="true" aria-label="Photo" onClick={() => setOpen(false)}>
          <img src={fileUrl(id)} alt="Photo" />
          <button type="button" autoFocus aria-label="Close"><Icon name="close" size={22} /></button>
        </div>
      )}
    </>
  );
}

function Voice({ id, seconds }: { id: string; seconds: number }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [failed, setFailed] = useState(false);
  function toggle() {
    const el = audio.current!;
    if (!el.paused) return el.pause();
    // One voice at a time.
    document.querySelectorAll("audio").forEach((other) => other !== el && other.pause());
    el.play().then(() => setFailed(false), () => setFailed(true));
  }
  return (
    <span className="att-voice">
      <button type="button" onClick={toggle} aria-label={playing ? "Pause" : "Play the voice message"}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">{playing ? <path d="M7 5h4v14H7zM13 5h4v14h-4z" /> : <path d="M8 5l11 7-11 7z" />}</svg>
      </button>
      <span className="att-bar" aria-hidden="true"><span style={{ width: `${seconds ? Math.min(100, (at / seconds) * 100) : 0}%` }} /></span>
      <span className="att-time">{failed ? "Cannot play" : clockOf(playing || at ? at : seconds)}</span>
      <audio ref={audio} src={fileUrl(id)} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setAt(0)} onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)} onError={() => setFailed(true)} />
    </span>
  );
}
