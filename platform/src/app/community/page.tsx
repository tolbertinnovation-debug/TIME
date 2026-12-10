import Link from "next/link";
import { lockCommunityAction, pinCommunityAction, removeCommunityAction, sendCommunityAction } from "@/app/community-chat-actions";
import { ChatRoom } from "@/components/class-chat";
import { Icon } from "@/components/icons";
import { formatDateTime } from "@/lib/format";
import { communityItems, communityLocked, communityPlace, latestAnnouncements, markCommunityRead } from "@/lib/community";
import { prisma } from "@/lib/db";
import { ROLE_LABEL, type Role } from "@/lib/permissions";
import { requireUser } from "@/lib/session";

export const metadata = { title: "TIME Community" };

export default async function Community() {
  const user = await requireUser();
  const place = communityPlace(user);
  const [messages, locked, announcements, members] = await Promise.all([
    communityItems(user.id),
    communityLocked(),
    latestAnnouncements(3),
    prisma.user.count({ where: { status: "ACTIVE" } }),
  ]);
  await markCommunityRead(user.id);
  return (
    <div className="stack">
      <header className="hero hero-compact room-hero">
        <div className="hero-text">
          <p className="hero-date"><Icon name="globe" size={16} />TIME Community</p>
          <h1>Everyone at TIME, in one place</h1>
          <p>Chat with students and staff from every TIME school. Announcements from the TIME office appear here too.</p>
        </div>
      </header>
      <div className="room-layout">
        <ChatRoom
          feed="/api/community" me={user.id} staff={place.staff} moderate={place.moderate} announce={place.announce}
          initial={messages} initialLocked={locked} serverNow={new Date().toISOString()}
          text={{ audience: "the TIME Community", moderator: "the TIME office", welcome: "Welcome to the TIME Community.", welcomeText: "Say hello to students and staff from every TIME school." }}
          send={sendCommunityAction} remove={removeCommunityAction} pin={pinCommunityAction} lock={lockCommunityAction}
        />
        <aside className="stack room-side">
          <section className="card stack" aria-labelledby="ann-h">
            <h2 id="ann-h"><Icon name="megaphone" size={18} /> Announcements</h2>
            {announcements.length === 0 ? <p className="muted small">No announcements yet.</p> : (
              <ul className="ann-list">
                {announcements.map((a) => (
                  <li key={a.id}>
                    <p className="ann-body">{a.body.length > 220 ? `${a.body.slice(0, 220)}…` : a.body}</p>
                    <p className="small muted">{a.author ? `${a.author.name} · ${ROLE_LABEL[a.author.role as Role]}` : "TIME office"} · <time dateTime={a.createdAt.toISOString()}>{formatDateTime(a.createdAt)}</time></p>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="card stack" aria-labelledby="people-h">
            <h2 id="people-h"><Icon name="users" size={18} /> {members.toLocaleString("en")} people</h2>
            <p className="small muted">Find classmates and students from other schools, see their profiles and write to them privately.</p>
            <div className="row"><Link className="btn ghost sm" href="/people">Find people</Link><Link className="btn ghost sm" href="/account/settings">Your profile</Link></div>
            <p className="small muted">Be kind and respectful. To report a message, choose Report under it. The TIME office can remove messages.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
