"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

// A tap answers at once: a green line runs along the top until the new page is there.
function Bar() {
  const path = usePathname();
  const search = useSearchParams().toString();
  const [busy, setBusy] = useState(false);
  useEffect(() => { setBusy(false); }, [path, search]);
  useEffect(() => {
    const tap = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target || a.hasAttribute("download") || a.origin !== location.origin || a.pathname.startsWith("/api/")) return;
      if (a.pathname !== location.pathname || a.search !== location.search) setBusy(true);
    };
    document.addEventListener("click", tap, true);
    return () => document.removeEventListener("click", tap, true);
  }, []);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setBusy(false), 15_000);
    return () => clearTimeout(timer);
  }, [busy]);
  return busy ? <div className="nav-progress" aria-hidden="true" /> : null;
}

export function NavProgress() {
  return <Suspense fallback={null}><Bar /></Suspense>;
}
