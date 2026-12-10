"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { savePhotoAction } from "@/app/profile-actions";
import { Avatar } from "@/components/avatar";
import { Icon } from "@/components/icons";
import { PHOTO_MAX_BYTES, PHOTO_SIZE } from "@/lib/people-rules";

// Turns any photo into a small square JPEG on the person's own phone, so only a few kilobytes are sent.
async function squareJpeg(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    if (!side) throw new Error("empty");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = PHOTO_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE);
    // The middle of the photo, where a face usually is.
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
    for (const quality of [0.85, 0.7, 0.55]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= PHOTO_MAX_BYTES) return blob;
    }
    throw new Error("too big");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function PhotoPicker({ name, photo }: { name: string; photo: string | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function choose(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setMessage(null);
    try {
      const blob = await squareJpeg(file);
      setPreview(URL.createObjectURL(blob));
      const form = new FormData();
      form.append("photo", blob, "photo.jpg");
      const result = await savePhotoAction(form);
      if ("error" in result) { setMessage({ kind: "error", text: result.error }); setPreview(null); }
      else { setMessage({ kind: "ok", text: "Your new photo is saved." }); router.refresh(); }
    } catch {
      setMessage({ kind: "error", text: "That picture could not be opened. Please choose a JPG or PNG photo." });
      setPreview(null);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="photo-pick">
      <Avatar name={name} photo={preview ?? photo} size={96} className="photo-big" />
      <div className="stack sm">
        <input ref={input} id="photo" className="file-hidden" type="file" accept="image/*" onChange={(e) => choose(e.target.files?.[0])} disabled={busy} />
        <div className="row">
          <label htmlFor="photo" className={`btn ${busy ? "disabled" : ""}`} aria-disabled={busy}>
            <Icon name="camera" size={18} />{busy ? "Saving…" : photo ? "Change photo" : "Add a photo"}
          </label>
        </div>
        <p className="small muted">A clear photo of your face helps classmates and lecturers recognise you. Only people signed in to TIME Learning can see it.</p>
        {message && <p className={`notice ${message.kind === "ok" ? "ok" : "error"}`} role={message.kind === "ok" ? "status" : "alert"}>{message.text}</p>}
      </div>
    </div>
  );
}
