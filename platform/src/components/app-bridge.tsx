"use client";

// In the TIME Android app: lets this phone ring, and show new messages, when the app is closed.
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import type { AppConfig } from "@/lib/push-config";
import { tellApp, timeApp } from "@/lib/time-app";

export function AppBridge({ push }: { push: AppConfig | null }) {
  const router = useRouter();
  const config = push && JSON.stringify(push);
  useEffect(() => {
    const app = timeApp();
    if (!app || !config) return;
    app.onmessage = (e) => {
      try {
        const said = JSON.parse(e.data);
        if (said.type === "token") void fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: said.token }) }).catch(() => {});
        if (said.type === "call") window.dispatchEvent(new Event("time-call"));
        // A new message while the app is in front: the count on Messages follows.
        if (said.type === "message" && !location.pathname.startsWith("/call/")) router.refresh();
      } catch { /* not for us */ }
    };
    tellApp({ type: "push", config: JSON.parse(config) });
  }, [config, router]);
  return null;
}
