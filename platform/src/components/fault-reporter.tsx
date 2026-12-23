"use client";

import { useEffect } from "react";
import { isNoise } from "@/lib/fault-rules";

const reported = new Set<string>();

export function reportFault(message: string) {
  if (isNoise(message) || reported.has(message) || reported.size >= 5) return;
  reported.add(message);
  void fetch("/api/client-error", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: location.pathname, message: message.slice(0, 4000) }), keepalive: true }).catch(() => {});
}

// Notices when something fails on the phone, so TIME can fix it before anyone has to complain.
export function FaultReporter() {
  useEffect(() => {
    const failed = (e: ErrorEvent) => reportFault(e.message);
    const refused = (e: PromiseRejectionEvent) => reportFault(e.reason instanceof Error ? e.reason.message : String(e.reason ?? ""));
    window.addEventListener("error", failed);
    window.addEventListener("unhandledrejection", refused);
    return () => { window.removeEventListener("error", failed); window.removeEventListener("unhandledrejection", refused); };
  }, []);
  return null;
}
