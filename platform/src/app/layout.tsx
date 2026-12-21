import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import Image from "next/image";
import Link from "next/link";
import "./globals.css";
import { signOutAction } from "@/app/actions";
import { Icon } from "@/components/icons";
import { NavLink } from "@/components/nav-link";
import { ScrollNav } from "@/components/scroll-nav";
import { OfflineSupport } from "@/components/offline";
import { can, ROLE_LABEL } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { isStaff } from "@/lib/message-rules";
import { unreadMessageCount } from "@/lib/messages";
import { unreadChatTotal } from "@/lib/class-chat";
import { communityUnread } from "@/lib/community";
import { Avatar } from "@/components/avatar";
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

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const [unread, unreadMessages, unreadCommunity] = user
    ? await Promise.all([
      prisma.notification.count({ where: { userId: user.id, readAt: null } }),
      // Private messages and new messages in the person's class chats.
      Promise.all([unreadMessageCount(user.id), unreadChatTotal(user)]).then(([a, b]) => a + b),
      communityUnread(user.id),
    ])
    : [0, 0, 0];
  return (
    <html lang="en" className={`${body.variable} ${display.variable} ${blackletter.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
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
          {user && (
            <ScrollNav>
                <NavLink href="/dashboard"><Icon name="home" />Home</NavLink>
                {can(user.role, "classes.apply") && <NavLink href="/my-classes"><Icon name="book" />My classes</NavLink>}
                {can(user.role, "classes.apply") && <NavLink href="/fees"><Icon name="wallet" />Fees</NavLink>}
                {can(user.role, "classes.apply") && <NavLink href="/certificates"><Icon name="award" />Certificates</NavLink>}
                {can(user.role, "classes.apply") && <NavLink href="/apply"><Icon name="pen" />Apply</NavLink>}
                {can(user.role, "finance.view") && <NavLink href="/finance"><Icon name="chart" />Finance</NavLink>}
                {(user.role === "LECTURER" || user.role === "FACILITATOR") && <NavLink href="/teach"><Icon name="board" />My classes</NavLink>}
                <NavLink href="/catalogue"><Icon name="grid" />Programs</NavLink>
                {can(user.role, "admin.area") && <NavLink href="/admin"><Icon name="shield" />Administration</NavLink>}
                <NavLink href="/help"><Icon name="help" />Help</NavLink>
                <NavLink href="/community"><Icon name="globe" />Community{unreadCommunity > 0 ? <span className="count">{unreadCommunity > 99 ? "99+" : unreadCommunity}<span className="skip"> new</span></span> : null}</NavLink>
                <NavLink href="/messages"><Icon name="chat" />Messages{unreadMessages > 0 ? <span className="count">{unreadMessages}<span className="skip"> unread</span></span> : null}</NavLink>
                <NavLink href="/notifications"><Icon name="bell" />Notifications{unread > 0 ? <span className="count">{unread}<span className="skip"> unread</span></span> : null}</NavLink>
            </ScrollNav>
          )}
        </header>
        <main id="main"><div className="wrap"><OfflineSupport signedIn={Boolean(user)} />{children}</div></main>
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
        {user && isStaff(user.role) && process.env.GRANDPA_API_KEY && <StaffAssistant firstName={user.name.split(" ")[0]} suggestions={SUGGESTIONS[user.role]} />}
      </body>
    </html>
  );
}
