"use client";

import { useEffect, useState } from "react";
import type { ChatResult } from "@/lib/chat-items";

export const LOCK_EVENT = "time-room-lock";
export const tellLock = (locked: boolean) => window.dispatchEvent(new CustomEvent(LOCK_EVENT, { detail: locked }));

// Lets only staff write, for example during an exam. It sits in "About this chat"; the open room hears of it at once.
export function RoomLock({ initial, lock }: { initial: boolean; lock: (locked: boolean) => Promise<ChatResult> }) {
  const [locked, setLocked] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    const heard = (e: Event) => setLocked((e as CustomEvent<boolean>).detail);
    window.addEventListener(LOCK_EVENT, heard);
    return () => window.removeEventListener(LOCK_EVENT, heard);
  }, []);
  async function change(next: boolean) {
    tellLock(next);
    const result = await lock(next);
    setProblem("error" in result ? result.error : null);
    if ("error" in result) tellLock(!next);
  }
  return (
    <>
      <label className="room-lock">
        <input type="checkbox" checked={locked} onChange={(e) => void change(e.target.checked)} />
        <span><strong>Only staff can write</strong> <span className="muted">(for example during an exam)</span></span>
      </label>
      {problem && <p className="notice error" role="alert">{problem}</p>}
    </>
  );
}
