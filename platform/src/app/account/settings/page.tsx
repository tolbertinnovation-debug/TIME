import Link from "next/link";
import { changePasswordAction, updatePhoneAction } from "@/app/account-actions";
import { requestDeletionAction } from "@/app/community-actions";
import { DELETION_KEEPS, DELETION_REASON_MAX, DELETION_REMOVES } from "@/lib/account-deletion";
import { removePhotoAction, saveActiveStatusAction, saveMessageAlertsAction, saveProfileAction } from "@/app/profile-actions";
import { PhotoPicker } from "@/components/photo-picker";
import { prisma } from "@/lib/db";
import { BIO_MAX, COUNTY_MAX } from "@/lib/people-rules";
import { Notices } from "@/components/notice";
import { MIN_PASSWORD } from "@/lib/auth-core";
import { ROLE_LABEL } from "@/lib/permissions";
import { realEmail } from "@/lib/phone";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Your account" };

export default async function AccountSettings({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const me = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { bio: true, county: true, showActive: true, pushMessages: true } });
  return (
    <div className="stack lg" style={{ maxWidth: 560 }}>
      <div className="stack">
        <h1>Your account</h1>
        <Notices params={await searchParams} />
      </div>

      <section className="card stack" aria-labelledby="profile-h">
        <div className="row between">
          <h2 id="profile-h">Your profile</h2>
          <Link href={`/people/${user.id}`}>See your profile</Link>
        </div>
        <p className="small muted">Your photo and a few words about you, for students and staff across TIME.</p>
        <PhotoPicker name={user.name} photo={user.photo ?? null} />
        {user.photo && <form action={removePhotoAction}><button className="btn ghost sm" type="submit">Remove photo</button></form>}
        <form className="form" action={saveProfileAction}>
          <div className="field">
            <label htmlFor="bio">About me</label>
            <textarea id="bio" name="bio" rows={3} maxLength={BIO_MAX} defaultValue={me.bio ?? ""} placeholder="For example: I teach in Kakata and I am studying for my C-Certificate. I like football and maths." />
            <p className="small muted">Up to {BIO_MAX} characters. Please do not share your phone number or address here.</p>
          </div>
          <div className="field">
            <label htmlFor="county">County</label>
            <input id="county" name="county" type="text" maxLength={COUNTY_MAX} defaultValue={me.county ?? ""} autoComplete="address-level1" placeholder="e.g. Margibi" />
          </div>
          <div><button className="btn" type="submit">Save profile</button></div>
        </form>
      </section>

      <section className="card stack" aria-labelledby="active-h">
        <h2 id="active-h">Active status</h2>
        <p className="small muted">People who can message you see a green dot while you are using TIME Learning, or how long ago you were here.</p>
        <form className="form" action={saveActiveStatusAction}>
          <label className="row" style={{ gap: 8 }}><input type="checkbox" name="show" value="yes" defaultChecked={me.showActive} /><span>Show when I am active</span></label>
          <div><button className="btn ghost" type="submit">Save</button></div>
        </form>
      </section>

      <section className="card stack" aria-labelledby="alerts-h">
        <h2 id="alerts-h">Notifications on your phone</h2>
        <p className="small muted">In the TIME Android app, version 1.2.0 or newer, your phone can tell you about new messages when the app is closed. It shows who wrote, not what they wrote. Calls ring either way.</p>
        <form className="form" action={saveMessageAlertsAction}>
          <label className="row" style={{ gap: 8 }}><input type="checkbox" name="messages" value="yes" defaultChecked={me.pushMessages} /><span>Tell me about new messages</span></label>
          <div><button className="btn ghost" type="submit">Save</button></div>
        </form>
      </section>

      <section className="card stack" aria-labelledby="details-h">
        <h2 id="details-h">Your details</h2>
        <div tabIndex={0} className="table-wrap"><table><tbody>
          <tr><th scope="row">Name</th><td>{user.name}</td></tr>
          <tr><th scope="row">Email</th><td>{realEmail(user.email) ?? <span className="muted">None. You sign in with your phone number.</span>}</td></tr>
          <tr><th scope="row">Role</th><td>{ROLE_LABEL[user.role]}</td></tr>
        </tbody></table></div>
        <p className="small muted">Your name appears on your certificate, so only the Registrar can change it. To correct your name or email, <Link href="/help">ask through Help</Link>.</p>
        <form className="form" action={updatePhoneAction}>
          <div className="field">
            <label htmlFor="phone">Phone number</label>
            <input id="phone" name="phone" type="tel" autoComplete="tel" defaultValue={user.phone ?? ""} maxLength={30} />
            <p className="small muted">So that TIME can reach you about your classes and fees. You can also sign in with it. Leave it empty to remove it.</p>
          </div>
          <div><button className="btn ghost" type="submit">Save phone number</button></div>
        </form>
      </section>

      <section className="card stack" aria-labelledby="password-h">
        <h2 id="password-h">Change your password</h2>
        <p className="small muted">If an administrator gave you a password, change it here to one only you know. Changing it signs you out on every other phone or computer.</p>
        <form className="form" action={changePasswordAction}>
          <div className="field"><label htmlFor="current">Current password</label><input id="current" name="current" type="password" autoComplete="current-password" required /></div>
          <div className="field"><label htmlFor="next">New password</label><input id="next" name="next" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} maxLength={128} /><p className="small muted">At least {MIN_PASSWORD} characters. A short sentence you can remember works well.</p></div>
          <div className="field"><label htmlFor="repeat">New password again</label><input id="repeat" name="repeat" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} maxLength={128} /></div>
          <div><button className="btn" type="submit">Change password</button></div>
        </form>
      </section>

      <section className="card stack" aria-labelledby="delete-h">
        <h2 id="delete-h">Delete your account</h2>
        <p className="small muted">You can ask TIME to delete your account. An administrator does it, normally within 7 days, and tells you first through Help.</p>
        <details>
          <summary>What is deleted and what is kept</summary>
          <div className="stack" style={{ marginTop: 8 }}>
            <p className="small"><strong>Deleted:</strong></p>
            <ul className="small">{DELETION_REMOVES.map((t) => <li key={t}>{t}</li>)}</ul>
            <p className="small"><strong>Kept, as the law and our accreditation require:</strong></p>
            <ul className="small">{DELETION_KEEPS.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
        </details>
        <form className="form" action={requestDeletionAction}>
          <div className="field">
            <label htmlFor="reason">Why are you leaving? (optional)</label>
            <textarea id="reason" name="reason" rows={2} maxLength={DELETION_REASON_MAX} />
          </div>
          <label className="row" style={{ gap: 8, alignItems: "flex-start" }}><input type="checkbox" name="confirm" value="yes" required style={{ marginTop: 4 }} /><span className="small">I understand that my account will be deleted and I will not be able to sign in again.</span></label>
          <div><button className="btn danger" type="submit">Ask to delete my account</button></div>
        </form>
      </section>
    </div>
  );
}
