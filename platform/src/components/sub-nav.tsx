"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

// A row of section tabs. On a phone the row scrolls sideways, so the tab you are on is brought into view.
export function SubNav({ label, children }: { label: string; children: React.ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  const path = usePathname();
  useEffect(() => {
    let live = true;
    const centre = () => {
      const el = nav.current, current = el?.querySelector<HTMLElement>('[aria-current="page"]');
      if (!live || !el || !current) return;
      const from = current.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft;
      el.scrollLeft = from - (el.clientWidth - current.offsetWidth) / 2;
    };
    centre();
    // The tabs' widths change once the fonts have loaded.
    document.fonts?.ready.then(centre);
    return () => { live = false; };
  }, [path]);
  return <nav ref={nav} className="subnav" aria-label={label}>{children}</nav>;
}
