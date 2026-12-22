"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { VoicePlayer } from "@/components/voice-player";
import { fileUrl, type ChatFileRef } from "@/lib/chat-media";

// A photo or voice note inside a message.
export function Attachment({ file }: { file: ChatFileRef }) {
  return file.kind === "photo" ? <Photo id={file.id} /> : <VoicePlayer src={fileUrl(file.id)} seconds={file.seconds ?? 0} wave={file.wave} />;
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
