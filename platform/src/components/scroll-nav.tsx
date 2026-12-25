"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

// The main menu. On a phone it scrolls sideways: the current page is scrolled into view, the edges
// fade where more items are hidden, and an arrow button shows the rest. The arrow gets a red dot when
// an unread count (messages, notifications) is out of sight, so nothing new is missed.
export function ScrollNav({ children }: { children: React.ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  const path = usePathname();
  const [edges, setEdges] = useState({ left: false, right: false, hiddenCount: false });

  const measure = useCallback(() => {
    const el = nav.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    const box = el.getBoundingClientRect();
    const hiddenCount = [...el.querySelectorAll(".count")].some((c) => {
      const r = c.getBoundingClientRect();
      // Messages and notifications are in the top bar on a phone, not here.
      return r.width > 0 && (r.left >= box.right - 36 || r.right <= box.left);
    });
    setEdges((e) => (e.left === left && e.right === right && e.hiddenCount === hiddenCount ? e : { left, right, hiddenCount }));
  }, []);

  // Bring the current page's item into view (sideways only, never moving the page itself).
  // Runs again once the fonts have loaded, because the items' widths change then.
  useEffect(() => {
    const centre = () => {
      const el = nav.current;
      const current = el?.querySelector<HTMLElement>('[aria-current="page"]');
      if (el && current) {
        const target = current.offsetLeft - (el.clientWidth - current.offsetWidth) / 2;
        el.scrollLeft = Math.max(0, Math.min(target, el.scrollWidth - el.clientWidth));
      }
      measure();
    };
    centre();
    let live = true;
    document.fonts?.ready.then(() => { if (live) centre(); });
    return () => { live = false; };
  }, [path, measure]);

  useEffect(() => {
    const el = nav.current;
    if (!el) return;
    el.addEventListener("scroll", measure, { passive: true });
    const resized = new ResizeObserver(measure);
    resized.observe(el);
    return () => { el.removeEventListener("scroll", measure); resized.disconnect(); };
  }, [measure]);

  // The arrow is for mouse and touch only: keyboard and screen reader users reach every item in the menu itself.
  const more = () => nav.current?.scrollBy({ left: nav.current.clientWidth * 0.7, behavior: "smooth" });

  return (
    <div className="navbar" data-more-left={edges.left || undefined} data-more-right={edges.right || undefined}>
      <nav ref={nav} className="wrap nav" aria-label="Main">{children}</nav>
      {edges.right && (
        <button type="button" className="nav-more" onClick={more} aria-hidden="true" tabIndex={-1} title="More">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          {edges.hiddenCount && <span className="nav-more-dot" />}
        </button>
      )}
    </div>
  );
}
