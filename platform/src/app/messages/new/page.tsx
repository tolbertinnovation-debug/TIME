import Link from "next/link";
import { sendMessageAction } from "@/app/message-actions";
import { Icon } from "@/components/icons";
import { PeoplePicker } from "@/components/messages";
import { Notices } from "@/components/notice";
import { GROUP_MAX, isStaff, MESSAGE_MAX } from "@/lib/message-rules";
import { contactsFor, groupsFor } from "@/lib/messages";
import { STUDENT_RECIPIENT_MAX } from "@/lib/people-rules";
import { requireUser } from "@/lib/session";

export const metadata = { title: "New message" };

const list = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);

export default async function NewMessage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = await searchParams;
  const [contacts, groups] = await Promise.all([contactsFor(user), groupsFor(user)]);
  const preGroups = list(params.group);
  const body = typeof params.body === "string" ? params.body.slice(0, MESSAGE_MAX) : "";
  const staff = isStaff(user.role);
  return (
    <div className="stack lg" style={{ maxWidth: 820 }}>
      <div className="stack">
        <p className="small"><Link href="/messages">Messages</Link></p>
        <h1>New message</h1>
        <p className="muted">
          {staff
            ? "Write to one person, several people, a whole class or a group of staff."
            : `Write to classmates and students from any TIME school (up to ${STUDENT_RECIPIENT_MAX} at once), to the lecturers and facilitators of your classes, or to the registrar and finance offices.`}
        </p>
        <Notices params={params} />
      </div>
      <form className="card form" action={sendMessageAction}>
        <fieldset className="stack">
          <legend>To</legend>
          <PeoplePicker contacts={contacts} initial={list(params.to)} />
        </fieldset>
        {groups.length > 0 && (
          <fieldset className="stack">
            <legend>Or a whole group</legend>
            <div className="group-grid">
              {groups.map((g) => (
                <label className="check group-option" key={g.key}>
                  <input type="checkbox" name="group" value={g.key} defaultChecked={preGroups.includes(g.key)} disabled={g.count === 0} />
                  <span>{g.label} <small className="muted">({g.count} {g.count === 1 ? "person" : "people"})</small></span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <fieldset className="stack">
          <legend>When it goes to more than one person</legend>
          <label className="check"><input type="radio" name="mode" value="separate" defaultChecked={staff} /><span><strong>Separate messages.</strong> Each person gets it privately and replies only to you.{staff ? " Best for a class or a reminder." : ""}</span></label>
          <label className="check"><input type="radio" name="mode" value="group" defaultChecked={!staff} /><span><strong>One group conversation.</strong> Everyone sees every reply. Up to {staff ? GROUP_MAX : STUDENT_RECIPIENT_MAX + 1} people.</span></label>
          <div className="field"><label htmlFor="title">Group name (for a group conversation)</label><input id="title" name="title" type="text" maxLength={80} placeholder={staff ? "For example: QuickBooks lecturers" : "For example: QuickBooks study group"} /></div>
        </fieldset>
        <div className="field">
          <label htmlFor="body">Message</label>
          <textarea id="body" name="body" required maxLength={MESSAGE_MAX} rows={7} defaultValue={body} />
        </div>
        <div><button className="btn" type="submit"><Icon name="send" size={18} />Send message</button></div>
      </form>
    </div>
  );
}
