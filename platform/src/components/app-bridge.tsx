"use client";

// In the TIME Android app: lets this phone ring when a call comes in and the app is closed.
import { useEffect } from "react";
import type { AppConfig } from "@/lib/push-config";
import { tellApp, timeApp } from "@/lib/time-app";

export function AppBridge({ push }: { push: AppConfig | null }) {
  const config = push && JSON.stringify(push);
  useEffect(() => {
    const app = timeApp();
    if (!app || !config) return;
    app.onmessage = (e) => {
      try {
        const said = JSON.parse(e.data);
        if (said.type === "token") void fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: said.token }) }).catch(() => {});
        if (said.type === "call") window.dispatchEvent(new Event("time-call"));
      } catch { /* not for us */ }
    };
    tellApp({ type: "push", config: JSON.parse(config) });
  }, [config]);
  return null;
}
