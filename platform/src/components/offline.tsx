"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { flush, keepOnly, waiting } from "@/lib/outbox";

// Must match the names in public/sw.js.
const PRIVATE_CACHES = ["time-pages-v1", "time-app-v1"];
const OWNER = "time-owner";
const forget = () => PRIVATE_CACHES.forEach((name) => caches.delete(name).catch(() => {}));

// Whether the platform can be reached. The browser's own answer is not enough: inside the Android
// app it can say "online" with no data, so a tiny file is also asked for now and then.
function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    let stopped = false;
    const check = async () => {
      let ok = navigator.onLine;
      if (ok) {
        try { ok = (await fetch("/ping.txt", { cache: "no-store", signal: AbortSignal.timeout(10_000) })).ok; } catch { ok = false; }
      }
      if (!stopped) setOnline(ok);
    };
    void check();
    const timer = setInterval(() => { if (document.visibilityState === "visible") void check(); }, 15_000);
    const events = ["online", "offline", "visibilitychange"];
    events.forEach((e) => window.addEventListener(e, check));
    return () => { stopped = true; clearInterval(timer); events.forEach((e) => window.removeEventListener(e, check)); };
  }, []);
  return online;
}

// Starts the service worker (public/sw.js), shows a banner while there is no connection, sends
// waiting messages and brings the screen up to date when it returns, and removes kept pages from
// the phone whenever nobody is signed in or someone else signs in.
export function OfflineSupport({ userId }: { userId: string | null }) {
  const router = useRouter();
  const path = usePathname();
  const online = useOnline();
  const [wasOffline, setWasOffline] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => { /* the app works without it */ });
    }
  }, []);

  useEffect(() => {
    if (!("caches" in window)) return;
    // Kept pages belong to the person who opened them: signing out clears them.
    if (!userId) { if (navigator.onLine) forget(); return; }
    try {
      const owner = localStorage.getItem(OWNER);
      if (owner && owner !== userId) { forget(); keepOnly(userId); }
      localStorage.setItem(OWNER, userId);
    } catch { /* storage is switched off */ }
  }, [userId]);

  useEffect(() => {
    if (userId && online) navigator.serviceWorker?.controller?.postMessage({ type: "keep", path });
  }, [userId, path, online]);

  // While there is no connection, nobody can be shown as active.
  useEffect(() => { document.documentElement.classList.toggle("offline", !online); }, [online]);

  // Tells the platform, once a minute while the screen is in view, that this person is here.
  useEffect(() => {
    if (!userId || !online) return;
    const here = () => { if (document.visibilityState === "visible") fetch("/api/presence", { method: "POST" }).catch(() => {}); };
    here();
    const timer = setInterval(here, 60_000);
    document.addEventListener("visibilitychange", here);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", here); };
  }, [userId, online]);

  useEffect(() => {
    if (!online) { setWasOffline(true); return; }
    if (!userId) return;
    void flush(userId);
    if (wasOffline) { setWasOffline(false); router.refresh(); }
    const timer = setInterval(() => { if (waiting(userId).length) void flush(userId); }, 8_000);
    return () => clearInterval(timer);
  }, [online, userId, wasOffline, router]);

  if (online) return null;
  return (
    <p className="offline-bar" role="status">
      You have no connection. You can read saved lessons and recent pages. Messages you write are sent when you are back online.
    </p>
  );
}

type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "done"; saved: number; failed: number } | { kind: "error" };

// Saves a class's lessons on this phone so they can be read without a connection.
export function SaveForOffline({ paths, lessons }: { paths: string[]; lessons: number }) {
  const [supported, setSupported] = useState(false);
  const [state, setState] = useState<SaveState>({ kind: "idle" });

  useEffect(() => { setSupported(process.env.NODE_ENV === "production" && "serviceWorker" in navigator); }, []);
  if (!supported || lessons === 0) return null;

  async function save() {
    setState({ kind: "saving" });
    try {
      const registration = await navigator.serviceWorker.ready;
      const result = await new Promise<{ saved: number; failed: number }>((resolve, reject) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = (e) => resolve(e.data);
        setTimeout(() => reject(new Error("timeout")), 120_000);
        registration.active?.postMessage({ type: "save", paths }, [channel.port2]);
      });
      setState({ kind: "done", ...result });
    } catch {
      setState({ kind: "error" });
    }
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div>
        <button className="btn ghost sm" type="button" onClick={save} title="Read this class's lessons on this phone with no connection" disabled={state.kind === "saving"}>
          {state.kind === "saving" ? "Saving lessons…" : "Save lessons for offline"}
        </button>
      </div>
      <p className="small muted" role="status">
        {state.kind === "saving" && "Keep this page open until saving has finished."}
        {state.kind === "done" && state.failed === 0 && `Saved. ${lessons === 1 ? "The lesson" : `All ${lessons} lessons`} in this class can now be read on this phone with no connection.`}
        {state.kind === "done" && state.failed > 0 && `Some pages could not be saved (${state.failed}). Check your connection and try again.`}
        {state.kind === "error" && "The lessons could not be saved. Check your connection and try again."}
      </p>
    </div>
  );
}
