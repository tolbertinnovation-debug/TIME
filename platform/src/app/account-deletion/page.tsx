import Link from "next/link";
import { DELETION_KEEPS, DELETION_REMOVES } from "@/lib/account-deletion";
import { getCurrentUser } from "@/lib/session";

export const metadata = { title: "Delete your account", description: "How to delete your TIME Learning account, and what is deleted and kept." };

// Open to everyone, so that people can find out how to delete an account before or after
// installing the app, as Google Play asks.
export default async function AccountDeletion() {
  const user = await getCurrentUser();
  return (
    <div className="stack lg" style={{ maxWidth: 680, margin: "0 auto" }}>
      <div className="stack">
        <h1>Delete your TIME Learning account</h1>
        <p className="muted">TIME Learning is the learning platform of TIME Inc. (Technical Institute for Many Empowerment), used on the web and in the TIME Learning app for Android.</p>
      </div>
      <section className="card stack" aria-labelledby="how-h">
        <h2 id="how-h">How to ask</h2>
        <ol className="stack" style={{ paddingLeft: 20, gap: 6 }}>
          <li>Sign in to TIME Learning, on the web or in the app.</li>
          <li>Open <strong>Your account</strong> (tap your name at the top).</li>
          <li>Under <strong>Delete your account</strong>, tick the box and tap <strong>Ask to delete my account</strong>.</li>
        </ol>
        <p>An administrator deletes the account, normally within 7 days, and replies to you through Help first.</p>
        <p className="small muted">If you cannot sign in, email <a href="mailto:tinstitute312@gmail.com?subject=Delete%20my%20TIME%20Learning%20account">tinstitute312@gmail.com</a> or call +231 777 891 104 from the phone number on your account. We will confirm that the account is yours before deleting it.</p>
        <div>{user ? <Link className="btn" href="/account/settings#delete-h">Go to your account</Link> : <Link className="btn" href="/sign-in?next=/account/settings">Sign in to ask</Link>}</div>
      </section>
      <section className="card stack" aria-labelledby="removed-h">
        <h2 id="removed-h">What is deleted</h2>
        <ul style={{ paddingLeft: 20 }}>{DELETION_REMOVES.map((t) => <li key={t}>{t}</li>)}</ul>
      </section>
      <section className="card stack" aria-labelledby="kept-h">
        <h2 id="kept-h">What is kept</h2>
        <p className="small muted">TIME is an accredited teacher-training institute, so some records must be kept after an account is deleted. They no longer carry your name or contact details on the platform.</p>
        <ul style={{ paddingLeft: 20 }}>{DELETION_KEEPS.map((t) => <li key={t}>{t}</li>)}</ul>
        <p className="small">To ask about these records, contact the TIME office. Read the full <a href="https://www.timeliberia.org/privacy">privacy policy</a>.</p>
      </section>
    </div>
  );
}
