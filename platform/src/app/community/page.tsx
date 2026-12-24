import Link from "next/link";
import { editCommunityAction, lockCommunityAction, pinCommunityAction, removeCommunityAction, sendCommunityAction } from "@/app/community-chat-actions";
import { ChatHead } from "@/components/chat-head";
import { ChatRoom } from "@/components/class-chat";
import { RoomLock } from "@/components/room-lock";
import { RoomInfo } from "@/components/room-info";
import { activeCount } from "@/lib/presence";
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
  const [messages, locked, announcements, members, active] = await Promise.all([
    communityItems(user.id),
    communityLocked(),
    latestAnnouncements(3),
    prisma.user.count({ where: { status: "ACTIVE" } }),
    activeCount(user.id),
  ]);
  await markCommunityRead(user.id);
  return (
    <div className="chat-screen">
      <ChatHead
        face={<span className="avatar group community" aria-hidden="true"><Icon name="globe" size={22} /></span>}
        title="TIME Community"
        detail={`${members.toLocaleString("en")} people${active ? ` · ${active.toLocaleString("en")} active now` : ""}`}
      >
        <RoomInfo>
          {place.moderate && <RoomLock initial={locked} lock={lockCommunityAction} />}
          <p className="small muted">Chat with students and staff from every TIME school. Announcements from the TIME office appear here too.</p>
          <section className="stack" aria-labelledby="ann-h">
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
          <div className="row"><Link className="btn ghost sm" href="/people">Find people</Link><Link className="btn ghost sm" href="/account/settings">Your profile</Link></div>
          <p className="small muted">Be kind and respectful. Tap a message to reply to it or report it. The TIME office can remove messages.</p>
        </RoomInfo>
      </ChatHead>
      <ChatRoom
        feed="/api/community" me={user.id} staff={place.staff} moderate={place.moderate} announce={place.announce}
        initial={messages} initialLocked={locked} serverNow={new Date().toISOString()}
        text={{ audience: "the TIME Community", moderator: "the TIME office", welcome: "Welcome to the TIME Community.", welcomeText: "Say hello to students and staff from every TIME school." }}
        send={sendCommunityAction} edit={editCommunityAction} remove={removeCommunityAction} pin={pinCommunityAction} lock={lockCommunityAction}
      />
    </div>
  );
}
