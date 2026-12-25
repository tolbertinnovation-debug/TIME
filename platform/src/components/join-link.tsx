"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";

// A class's registration link, to copy or send on WhatsApp.
export function JoinLink({ url, course }: { url: string; course: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { /* copying is not allowed here: the link can be selected by hand */ }
  };
  const text = encodeURIComponent(`Register for ${course} at TIME Inc.: ${url}`);
  return (
    <div className="stack" style={{ gap: 10 }}>
      <input className="join-url" readOnly value={url} aria-label="Registration link" onFocus={(e) => e.currentTarget.select()} />
      <div className="row">
        <button type="button" className="btn sm" onClick={copy}><Icon name="copy" size={16} /><span aria-live="polite">{copied ? "Copied" : "Copy the link"}</span></button>
        <a className="btn ghost sm" href={`https://wa.me/?text=${text}`} target="_blank" rel="noopener">Send on WhatsApp</a>
      </div>
    </div>
  );
}
