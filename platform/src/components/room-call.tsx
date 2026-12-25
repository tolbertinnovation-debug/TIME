"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { CALL_LABEL, type CallKind, type LiveCall } from "@/lib/call-rules";

type Result = { call: LiveCall | null } | { error: string };
const CALL_EVENT = "time-room-call";
// The open room asks for news every few seconds; this passes on whether a call is going on.
export const tellCall = (call: LiveCall | null) => window.dispatchEvent(new CustomEvent(CALL_EVENT, { detail: call }));

function useCall(initial: LiveCall | null) {
  const [call, setCall] = useState(initial);
  // A private chat hears of a call when the page is refreshed, which it does every few seconds.
  const [known, setKnown] = useState(initial?.id);
  if (known !== initial?.id) { setKnown(initial?.id); setCall(initial); }
  useEffect(() => {
    const heard = (e: Event) => setCall((e as CustomEvent<LiveCall | null>).detail);
    window.addEventListener(CALL_EVENT, heard);
    return () => window.removeEventListener(CALL_EVENT, heard);
  }, []);
  return call;
}

// The call button at the top of a chat: a voice call or a video call. In a class chat only the staff have it.
export function CallButton({ initial, title, who, inside, start }: { inside: boolean; initial: LiveCall | null; title: string; who: string; start: (kind: CallKind) => Promise<Result> }) {
  const router = useRouter();
  const call = useCall(initial);
  const menu = useRef<HTMLDetailsElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function begin(kind: CallKind) {
    setBusy(true);
    const result = await start(kind).catch(() => ({ error: "The call could not be started. Check your connection and try again." }));
    setBusy(false);
    if ("error" in result) return setProblem(result.error);
    setProblem(null);
    tellCall(result.call);
    // Inside the platform the caller goes straight into the call.
    if (result.call?.inside) router.push(result.call.url);
    if (menu.current) menu.current.open = false;
  }
  if (call) return null;
  return (
    <details className="room-info" name="room-top" ref={menu}>
      <summary title={title}><Icon name="video" size={22} /><span className="skip">{title}</span></summary>
      <div className="room-panel stack">
        <h2>{title}</h2>
        {problem && <p className="notice error" role="alert">{problem}</p>}
        <div className="call-choices">
          <button type="button" className="btn" disabled={busy} onClick={() => void begin("VOICE")}><Icon name="phone" size={18} />Voice call</button>
          <button type="button" className="btn" disabled={busy} onClick={() => void begin("VIDEO")}><Icon name="video" size={18} />Video call</button>
        </div>
        <p className="small muted">{who} A voice call uses much less data.</p>
        {!inside && <p className="small muted">Calls open in Jitsi Meet, a free outside service. Tap Join first: it asks the person who opens the call to sign in with Google, Facebook or GitHub. Others just type a name and join.</p>}
      </div>
    </details>
  );
}

// Shown to everyone in the room while a call is going on.
export function CallBanner({ initial, me, mayEnd, end }: { me: string; initial: LiveCall | null; mayEnd: boolean; end: (callId: string) => Promise<Result> }) {
  const call = useCall(initial);
  const [problem, setProblem] = useState<string | null>(null);
  if (!call) return null;
  async function finish(id: string) {
    const result = await end(id).catch(() => ({ error: "The call could not be ended. Try again." }));
    if ("error" in result) return setProblem(result.error);
    setProblem(null);
    tellCall(result.call);
  }
  return (
    <div className="room-call" role="status">
      <Icon name={call.kind === "VOICE" ? "phone" : "video"} size={20} />
      <p><strong>{CALL_LABEL[call.kind]} now</strong><span>{problem ?? `Started by ${call.by}`}</span></p>
      {call.inside ? <Link className="btn sm" href={call.url} prefetch={false}>Join</Link> : <a className="btn sm" href={call.url} target="_blank" rel="noopener noreferrer">Join</a>}
      {(mayEnd || call.byId === me) && <button type="button" className="btn danger sm" onClick={() => void finish(call.id)}>End</button>}
    </div>
  );
}
