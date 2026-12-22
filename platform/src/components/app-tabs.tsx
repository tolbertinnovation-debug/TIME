"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";

export type MenuItem = { href: string; icon: IconName; label: string; count?: number };

// Inside the TIME Learning Android app (and when the platform is installed on a phone's home
// screen), the menu becomes a tab bar along the bottom, like other phone apps: four main places
// and "More" for the rest. In a normal browser this is hidden and the menu at the top is used.
export function AppTabs({ tabs, more, children }: { tabs: MenuItem[]; more: { title: string; items: MenuItem[]; outside?: boolean }[]; children?: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const here = (href: string) => path === href || path.startsWith(`${href}/`);
  const moreCount = more.flatMap((g) => g.items).reduce((n, i) => n + (i.count ?? 0), 0);
  const inMore = more.some((g) => g.items.some((i) => here(i.href)));

  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", close);
    document.documentElement.classList.add("sheet-open");
    return () => { document.removeEventListener("keydown", close); document.documentElement.classList.remove("sheet-open"); };
  }, [open]);

  return (
    <>
      <nav className="app-tabs" aria-label="App menu">
        {tabs.map((t) => (
          <Link key={t.href} href={t.href} aria-current={here(t.href) && !open ? "page" : undefined}>
            <span className="app-tab-icon"><Icon name={t.icon} size={22} />{t.count ? <span className="app-badge">{t.count > 99 ? "99+" : t.count}<span className="skip"> new</span></span> : null}</span>
            <span className="app-tab-label">{t.label}</span>
          </Link>
        ))}
        <button type="button" aria-expanded={open} aria-controls={open ? "app-more" : undefined} aria-current={(inMore && !open) || open ? "page" : undefined} onClick={() => setOpen((o) => !o)}>
          <span className="app-tab-icon"><Icon name="grid" size={22} />{moreCount ? <span className="app-badge dot"><span className="skip">New items</span></span> : null}</span>
          <span className="app-tab-label">More</span>
        </button>
      </nav>
      {open && <div className="app-sheet-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />}
      {/* Only while open, so a closed menu adds no headings or duplicate links to the page. */}
      {open && (
        <div id="app-more" className="app-sheet" role="dialog" aria-modal="true" aria-label="More">
          <div className="app-sheet-grip" aria-hidden="true" />
          {more.map((group) => (
            <section key={group.title}>
              <h2 className="app-sheet-h">{group.title}</h2>
              <ul>
                {group.items.map((i) => (
                  <li key={i.href}>
                    {group.outside
                      ? <a href={i.href}><Icon name={i.icon} size={20} /><span>{i.label}</span></a>
                      : <Link href={i.href} onClick={() => setOpen(false)} aria-current={here(i.href) ? "page" : undefined}><Icon name={i.icon} size={20} /><span>{i.label}</span>{i.count ? <span className="count">{i.count > 99 ? "99+" : i.count}</span> : null}</Link>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {children}
        </div>
      )}
    </>
  );
}
