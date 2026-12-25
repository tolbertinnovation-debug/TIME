"use client";

// A call coming in, wherever the person is on the platform: who is calling, Answer and Decline.
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { declineCallAction } from "@/app/call-actions";
import { Avatar } from "@/components/avatar";
import { Icon } from "@/components/icons";
import { CALL_LABEL } from "@/lib/call-rules";
import type { Ring } from "@/lib/class-call";
import { startTone } from "@/lib/ring-tone";

const LOOK_MS = 12_000;
const RINGING_MS = 3_000;
const KEY = "time-call-seen";
const seen = (id: string) => { try { return sessionStorage.getItem(KEY) === id; } catch { return false; } };

export function Ringer() {
  const [ring, setRing] = useState<Ring | null>(null);
  const router = useRouter();
  const path = usePathname();
  const onCall = path.startsWith("/call/");
  const answer = useRef<HTMLButtonElement>(null);
  const id = ring?.id;

  useEffect(() => {
    if (onCall) { setRing(null); return; }
    let stopped = false;
    const look = async () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      try {
        const res = await fetch("/api/calls/ringing", { cache: "no-store" });
        if (!res.ok || stopped) return;
        const { ring: r }: { ring: Ring | null } = await res.json();
        if (!stopped) setRing((old) => (!r || seen(r.id) ? null : old?.id === r.id ? old : r));
      } catch { /* no connection: look again later */ }
    };
    void look();
    const timer = setInterval(look, id ? RINGING_MS : LOOK_MS);
    document.addEventListener("visibilitychange", look);
    // The TIME app says so the moment a call comes in.
    window.addEventListener("time-call", look);
    return () => { stopped = true; clearInterval(timer); document.removeEventListener("visibilitychange", look); window.removeEventListener("time-call", look); };
  }, [onCall, id]);

  useEffect(() => {
    if (!id) return;
    answer.current?.focus();
    return startTone("ring");
  }, [id]);

  if (!ring || onCall) return null;
  const done = () => { try { sessionStorage.setItem(KEY, ring.id); } catch { /* private browsing */ } setRing(null); };
  return (
    <div className="ringer" role="alertdialog" aria-labelledby="ringer-who" aria-describedby="ringer-what">
      <Avatar name={ring.from} photo={ring.photo} size={52} />
      <div className="grow">
        <strong id="ringer-who">{ring.from}</strong>
        <span id="ringer-what">{CALL_LABEL[ring.kind]}{ring.where ? ` · ${ring.where}` : ""}</span>
      </div>
      <button type="button" className="call-btn end" title={ring.direct ? "Decline" : "Not now"} onClick={() => { done(); if (ring.direct) void declineCallAction(ring.id).catch(() => {}); }}><Icon name="phone" size={22} /><span className="skip">{ring.direct ? "Decline" : "Not now"}</span></button>
      <button ref={answer} type="button" className="call-btn go" title="Answer" onClick={() => { done(); router.push(`/call/${ring.id}`); }}><Icon name="phone" size={22} /><span className="skip">Answer</span></button>
    </div>
  );
}
