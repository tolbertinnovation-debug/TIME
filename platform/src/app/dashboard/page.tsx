import Link from "next/link";
import { realEmail } from "@/lib/phone";
import { StudentHome, TeachingHome } from "@/components/home";
import { Icon } from "@/components/icons";
import { Notices } from "@/components/notice";
import { unreadMessageCount } from "@/lib/messages";
import { chatUnread } from "@/lib/class-chat";
import { latestAnnouncements } from "@/lib/community";
import { prisma } from "@/lib/db";
import { formatUsd, WARN_DAYS } from "@/lib/fees";
import { feeStatuses } from "@/lib/fees-data";
import { studentAgenda, teachingAgenda } from "@/lib/home";
import { can, ROLE_LABEL, visibleApprovalTypes } from "@/lib/permissions";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Home" };

// Liberia keeps GMT all year.
function greeting(now: Date) {
  const hour = now.getUTCHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}
const TODAY = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Monrovia" });

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = await searchParams;
  const types = visibleApprovalTypes(user.role);
  const teaches = user.role === "LECTURER" || user.role === "FACILITATOR";
  const [myRequest, pendingCount, courseCount, myEnrolments, myTeaching, unread] = await Promise.all([
    prisma.approvalRequest.findFirst({ where: { requestedById: user.id, status: "PENDING", type: "STAFF_ACCESS" } }),
    types.length ? prisma.approvalRequest.count({ where: { status: "PENDING", type: { in: types } } }) : Promise.resolve(0),
    prisma.course.count({ where: { active: true } }),
    can(user.role, "classes.apply") ? prisma.enrolment.count({ where: { userId: user.id, status: "ACTIVE" } }) : Promise.resolve(0),
    teaches ? prisma.classStaff.count({ where: { userId: user.id } }) : Promise.resolve(0),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  const unreadMessages = await unreadMessageCount(user.id);
  // Warn a student whose balance is due soon, or whose access is paused.
  const mine = can(user.role, "classes.apply") ? await prisma.enrolment.findMany({ where: { userId: user.id, status: "ACTIVE" }, select: { id: true } }) : [];
  const fees = [...(await feeStatuses(mine.map((e) => e.id))).values()];
  const [learning, teaching] = await Promise.all([
    can(user.role, "classes.apply") ? studentAgenda(user.id) : Promise.resolve([]),
    user.role === "LECTURER" || user.role === "FACILITATOR" ? teachingAgenda(user.id, user.role) : Promise.resolve([]),
  ]);
  // New class chat messages, for the classes the person can open.
  const chat = await chatUnread(user.id, [...learning.filter((c) => c.hasAccess).map((c) => c.classId), ...teaching.map((c) => c.classId)]);
  // The latest TIME announcement from the last two weeks, and a nudge to add a photo.
  const [announcement] = await latestAnnouncements(1);
  const freshAnnouncement = announcement && Date.now() - announcement.createdAt.getTime() < 14 * 86_400_000 ? announcement : null;
  const paused = fees.filter((f) => !f.hasAccess);
  const dueSoon = fees.filter((f) => f.state === "OWING" && f.daysLeft !== null && f.daysLeft <= WARN_DAYS);
  return (
    <div className="stack lg">
      <div className="stack">
        <header className="hero">
          <div className="hero-text">
            <p className="hero-date"><Icon name="calendar" size={16} />{TODAY.format(new Date())}</p>
            <h1>{greeting(new Date())}, {user.name.split(" ")[0]}</h1>
            <p>You are signed in as <strong>{ROLE_LABEL[user.role]}</strong>.</p>
          </div>
        </header>
        {params.notice === "not-allowed" && <p className="notice error" role="alert">Your role does not allow you to open that page.</p>}
        <Notices params={params} />
        {paused.length > 0 && <p className="notice error" role="alert">You owe {formatUsd(paused.reduce((n, f) => n + f.balanceCents, 0))} and cannot open {paused.length === 1 ? "a class" : "some classes"} yet. <Link href="/fees">See your fees</Link>.</p>}
        {dueSoon.map((f, i) => <p className="notice info" role="status" key={i}>Your balance of {formatUsd(f.balanceCents)} is due in {f.daysLeft} {f.daysLeft === 1 ? "day" : "days"}. <Link href="/fees">Pay and tell Finance</Link>.</p>)}
        {unreadMessages > 0 && <p className="notice info" role="status">You have {unreadMessages} unread {unreadMessages === 1 ? "message" : "messages"}. <Link href="/messages">Open Messages</Link>.</p>}
        {unread > 0 && <p className="notice info" role="status">You have {unread} unread {unread === 1 ? "notification" : "notifications"}. <Link href="/notifications">Read {unread === 1 ? "it" : "them"}</Link>.</p>}
        {myRequest && <p className="notice info" role="status">Your staff access request is waiting for an administrator's decision.</p>}
      </div>
      {freshAnnouncement && (
        <section className="card announce-card" aria-labelledby="announce-h">
          <p className="room-announce" id="announce-h"><Icon name="megaphone" size={16} />Announcement{freshAnnouncement.author ? ` from ${freshAnnouncement.author.name}` : ""}</p>
          <p className="profile-bio">{freshAnnouncement.body.length > 400 ? `${freshAnnouncement.body.slice(0, 400)}…` : freshAnnouncement.body}</p>
          <p><Link href="/community">Open the TIME Community</Link></p>
        </section>
      )}
      {!user.photo && (
        <section className="card nudge" aria-labelledby="nudge-h">
          <span className="nudge-icon" aria-hidden="true"><Icon name="camera" size={22} /></span>
          <div className="grow">
            <h2 id="nudge-h">Add your photo</h2>
            <p className="small muted">Help classmates and students across TIME recognise you, and say a few words about yourself.</p>
          </div>
          <Link className="btn sm" href="/account/settings">Set up your profile</Link>
        </section>
      )}
      {learning.length > 0 && <StudentHome classes={learning} chat={chat} />}
      {teaching.length > 0 && <TeachingHome classes={teaching} marks={user.role === "LECTURER"} chat={chat} />}
      <div className="grid">
        {can(user.role, "classes.apply") && (myEnrolments > 0
          ? <Link className="tile" href="/my-classes"><b>{myEnrolments}</b><span>{myEnrolments === 1 ? "class" : "classes"} you are enrolled in</span></Link>
          : <Link className="tile" href="/apply"><b>Apply</b><span>to join a class in the next intake</span></Link>)}
        {teaches && <Link className="tile" href="/teach"><b>{myTeaching}</b><span>{myTeaching === 1 ? "class" : "classes"} assigned to you</span></Link>}
        <Link className="tile" href="/community"><b>Community</b><span>chat with students and staff across TIME</span></Link>
        <Link className="tile" href="/people"><b>People</b><span>find classmates and students from other schools</span></Link>
        <Link className="tile" href="/catalogue"><b>{courseCount}</b><span>courses across TIME's schools and programs</span></Link>
        {types.length > 0 && <Link className="tile" href="/admin/approvals"><b>{pendingCount}</b><span>{pendingCount === 1 ? "request is" : "requests are"} waiting for a decision</span></Link>}
        {can(user.role, "admin.area") && <Link className="tile" href="/admin"><b>Administration</b><span>accounts, approvals and the activity log</span></Link>}
      </div>
      <section className="card stack" aria-labelledby="account-h">
        <h2 id="account-h">Your account</h2>
        <p>{user.name}<br /><span className="muted">{[realEmail(user.email), user.phone].filter(Boolean).join(" · ")}</span></p>
        <p className="small"><Link href="/account/settings">Change your password or phone number</Link></p>
        {user.role === "STUDENT" && <p className="small">Do you teach or work at TIME? <Link href="/account/staff-access">Ask for staff access</Link>.</p>}
      </section>
    </div>
  );
}
