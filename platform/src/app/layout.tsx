import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import Image from "next/image";
import Link from "next/link";
import "./globals.css";
import { signOutAction } from "@/app/actions";
import { Icon } from "@/components/icons";
import { NavLink } from "@/components/nav-link";
import { ScrollNav } from "@/components/scroll-nav";
import { AppTabs, type MenuItem } from "@/components/app-tabs";
import { OfflineSupport } from "@/components/offline";
import { FaultReporter } from "@/components/fault-reporter";
import { TableCards } from "@/components/table-cards";
import { AppBridge } from "@/components/app-bridge";
import { pushAppConfig } from "@/lib/push";
import { Ringer } from "@/components/ringer";
import { livekitKeys } from "@/lib/livekit";
import { NavProgress } from "@/components/nav-progress";
import { can, ROLE_LABEL } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { isStaff } from "@/lib/message-rules";
import { unreadMessageCount } from "@/lib/messages";
import { unreadChatTotal } from "@/lib/class-chat";
import { communityUnread } from "@/lib/community";
import { Avatar } from "@/components/avatar";
import { mayAddLessonFiles } from "@/lib/lesson-files";
import { SUGGESTIONS } from "@/lib/staff-assistant";
import { StaffAssistant } from "@/components/staff-assistant";
import { getCurrentUser } from "@/lib/session";

const body = localFont({ src: "../fonts/dm-sans-latin.woff2", weight: "400 700", variable: "--font-body", display: "swap" });
const display = localFont({ src: "../fonts/manrope-latin.woff2", weight: "500 800", variable: "--font-display", display: "swap" });
// Used only for the holder's name on certificates, so it is not preloaded on every page.
const blackletter = localFont({ src: "../fonts/unifrakturcook-latin-700.woff2", weight: "700", variable: "--font-blackletter", display: "swap", preload: false });

export const metadata: Metadata = {
  title: { default: "TIME Learning", template: "%s | TIME Learning" },
  description: "The online learning platform of the Technical Institute for Many Empowerment (TIME) Inc., Liberia.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#435e25", width: "device-width", initialScale: 1 };

// TIME's public website, linked from the footer so students can find their way back.
const WEBSITE = "https://www.timeliberia.org/";

// Marks the page as running inside the TIME Learning Android app (its own web view says so in its
// user agent; Chrome's Trusted Web Activity and a home-screen install show as "standalone"), before
// the page is drawn, so the app layout appears at once with no flash of the website layout.
const APP_MODE = `try{if(/TIMELearningApp/.test(navigator.userAgent)||matchMedia("(display-mode: standalone)").matches)document.documentElement.classList.add("app")}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const [unread, unreadMessages, unreadCommunity, studies] = user
    ? await Promise.all([
      prisma.notification.count({ where: { userId: user.id, readAt: null } }),
      // Private messages and new messages in the person's class chats.
      Promise.all([unreadMessageCount(user.id), unreadChatTotal(user)]).then(([a, b]) => a + b),
      communityUnread(user.id),
      // A member of staff can also be a student in a class.
      can(user.role, "classes.apply") ? 0 : prisma.enrolment.count({ where: { userId: user.id } }),
    ])
    : [0, 0, 0, 0];
  // The main menu, used for the row of tabs at the top in a browser and the tab bar in the app.
  const menu: MenuItem[] | null = user ? [
    { href: "/dashboard", icon: "home", label: "Home" },
    ...(can(user.role, "classes.apply") ? [
      { href: "/my-classes", icon: "book", label: "My classes" },
      { href: "/fees", icon: "wallet", label: "Fees" },
      { href: "/certificates", icon: "award", label: "Certificates" },
      { href: "/apply", icon: "pen", label: "Apply" },
    ] satisfies MenuItem[] : []),
    ...(can(user.role, "finance.view") ? [{ href: "/finance", icon: "chart", label: "Finance" }] satisfies MenuItem[] : []),
    ...(user.role === "LECTURER" || user.role === "FACILITATOR" ? [{ href: "/teach", icon: "board", label: "My classes" }] satisfies MenuItem[] : []),
    ...(studies ? [
      { href: "/my-classes", icon: "book", label: "My studies" },
      { href: "/fees", icon: "wallet", label: "My fees" },
      { href: "/certificates", icon: "award", label: "My certificates" },
    ] satisfies MenuItem[] : []),
    { href: "/catalogue", icon: "grid", label: "Programs" },
    ...(can(user.role, "admin.area") ? [{ href: "/admin", icon: "shield", label: "Administration" }] satisfies MenuItem[] : []),
    { href: "/help", icon: "help", label: "Help" },
    { href: "/community", icon: "globe", label: "Community", count: unreadCommunity },
    { href: "/messages", icon: "chat", label: "Messages", count: unreadMessages },
    { href: "/notifications", icon: "bell", label: "Notifications", count: unread },
  ] : null;
  // In the app: Home, the person's main work, Messages and Notifications along the bottom.
  const main = menu && (studies ? ["/teach", "/admin", "/finance", "/my-classes"] : ["/my-classes", "/teach", "/admin", "/finance", "/catalogue"]).map((h) => menu.find((m) => m.href === h)).find(Boolean);
  const tabs = menu && [menu[0], ...(main ? [{ ...main, label: main.href === "/admin" ? "Admin" : main.label === "My classes" ? "Classes" : main.label }] : []),
    ...menu.filter((m) => m.href === "/messages" || m.href === "/notifications").map((m) => ({ ...m, label: m.href === "/notifications" ? "Alerts" : m.label }))];
  const rest = menu && tabs ? menu.filter((m) => !tabs.some((t) => t.href === m.href)) : [];

  return (
    <html lang="en" className={`${body.variable} ${display.variable} ${blackletter.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: APP_MODE }} /></head>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <NavProgress />
        <TableCards />
        {user && <FaultReporter />}
        {user && livekitKeys() && <Ringer />}
        {user && <AppBridge push={livekitKeys() ? pushAppConfig() : null} />}
        <header className="site-header">
          <div className="wrap topbar">
            <Link className="brand" href={user ? "/dashboard" : "/sign-in"}>
              <Image src="/logo.png" alt="" width={40} height={40} priority />
              <span className="brand-text">
                <span className="brand-name">TIME Learning</span>
                <span className="brand-sub">Technical Institute for Many Empowerment</span>
              </span>
            </Link>
            {user ? (
              <div className="account">
                {/* On a phone's browser these two are always in sight here; elsewhere they are in the menu. */}
                {menu?.filter((m) => m.href === "/messages" || m.href === "/notifications").map((m) => (
                  <Link key={m.href} className="quick" href={m.href} title={m.label}><Icon name={m.icon} size={21} /><span className="skip">{m.label}{m.count ? `, ${m.count} unread` : ""}</span>{m.count ? <span className="count" aria-hidden="true">{m.count > 99 ? "99+" : m.count}</span> : null}</Link>
                ))}
                <Link className="who" href="/account/settings" title="Your account">
                  <Avatar name={user.name} photo={user.photo} className="avatar" />
                  <span className="who-text"><span className="who-name">{user.name}</span><span className="who-role">{ROLE_LABEL[user.role]}</span></span>
                </Link>
                <form action={signOutAction}><button className="btn ghost sm signout" type="submit"><Icon name="signout" size={16} /><span className="signout-text">Sign out</span></button></form>
              </div>
            ) : (
              <nav className="nav nav-public" aria-label="Main">
                <NavLink href="/catalogue">Courses</NavLink>
                <NavLink href="/verify">Check a certificate</NavLink>
                <NavLink href="/sign-in">Sign in</NavLink>
                <NavLink href="/sign-up">Create account</NavLink>
              </nav>
            )}
          </div>
          {user && menu && (
            <ScrollNav>
              {menu.map((m) => (
                <NavLink key={m.href} href={m.href}><Icon name={m.icon} />{m.label}{m.count ? <span className="count">{m.count > 99 ? "99+" : m.count}<span className="skip">{m.href === "/community" ? " new" : " unread"}</span></span> : null}</NavLink>
              ))}
            </ScrollNav>
          )}
        </header>
        <main id="main"><div className="wrap"><OfflineSupport userId={user?.id ?? null} />{children}</div></main>
        <footer className="site-footer no-print">
          <div className="wrap footer-inner">
            <div className="footer-brand">
              <Image src="/logo.png" alt="" width={44} height={44} />
              <div>
                <strong>Technical Institute for Many Empowerment (TIME) Inc.</strong>
                <p>Mid-Liberia Christian School System, Ben&apos;s Town Community, Marshall Education District, Margibi County, Liberia</p>
              </div>
            </div>
            <nav className="footer-links" aria-label="Footer">
              <a href={WEBSITE}>TIME Inc. website</a>
              <Link href="/verify">Check a certificate</Link>
              {user && <Link href="/help">Help</Link>}
              <a href={`${WEBSITE}privacy`}>Privacy</a>
              <Link href="/account-deletion">Delete your account</Link>
            </nav>
          </div>
          <div className="wrap footer-base"><span>© {new Date().getFullYear()} TIME Inc. · Liberia</span><span>Accredited by the Bureau of Teacher Education, Ministry of Education</span><span>Powered by <a href="https://tolbertinnovationhub.org" target="_blank" rel="noopener">Tolbert Innovation Hub</a></span></div>
        </footer>
        {user && tabs && (
          <AppTabs
            tabs={tabs}
            more={[
              { title: "Menu", items: [...rest, { href: "/account/settings", icon: "user", label: "Your account" }] },
              { title: "TIME Inc.", outside: true, items: [
                { href: WEBSITE, icon: "link", label: "TIME Inc. website" },
                { href: `${WEBSITE}privacy`, icon: "shield", label: "Privacy" },
                { href: "/account-deletion", icon: "block", label: "Delete your account" },
              ] },
            ]}
          >
            <form action={signOutAction} className="app-sheet-signout"><button className="btn ghost" type="submit"><Icon name="signout" size={18} />Sign out</button></form>
          </AppTabs>
        )}
        {user && isStaff(user.role) && process.env.GRANDPA_API_KEY && <StaffAssistant role={user.role} firstName={user.name.split(" ")[0]} suggestions={SUGGESTIONS[user.role]} canAddFiles={mayAddLessonFiles(user.role)} />}
      </body>
    </html>
  );
}
