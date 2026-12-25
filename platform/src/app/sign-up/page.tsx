import Link from "next/link";
import { redirect } from "next/navigation";
import { signUpAction } from "@/app/actions";
import { AuthShell } from "@/components/auth-shell";
import { Notices } from "@/components/notice";
import { PasswordField } from "@/components/password-field";
import { safeNext } from "@/lib/action-helpers";
import { MIN_PASSWORD } from "@/lib/auth-core";
import { getCurrentUser } from "@/lib/session";

export const metadata = { title: "Create account" };

export default async function SignUp({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const next = safeNext(params.next);
  if (await getCurrentUser()) redirect(next ?? "/dashboard");
  const keep = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : "");
  return (
    <AuthShell>
    <div className="card auth-card stack">
      <h1>Create your account</h1>
      <p className="muted">Every new account starts as a student account. Staff ask for their role after signing in.</p>
      <Notices params={params} />
      {next?.startsWith("/join") && <p className="notice">Create your account first. You will then go straight to registering for your class.</p>}
      {next?.startsWith("/apply") && <p className="notice">Create your account first. You will then go straight to the application.</p>}
      <form className="form" action={signUpAction}>
        {next && <input type="hidden" name="next" value={next} />}
        <div className="field"><label htmlFor="name">Full name</label><input id="name" name="name" type="text" autoComplete="name" required maxLength={100} defaultValue={keep("name")} /></div>
        <p className="small">Give your email address, your phone number, or both. You can sign in with either.</p>
        <div className="field"><label htmlFor="email">Email address</label><input id="email" name="email" type="email" autoComplete="email" defaultValue={keep("email")} /></div>
        <div className="field"><label htmlFor="phone">Phone number</label><input id="phone" name="phone" type="tel" autoComplete="tel" maxLength={30} placeholder="0777 123 456" defaultValue={keep("phone")} aria-describedby="phone-hint" /><span className="hint" id="phone-hint">Without an email, a forgotten password is reset by the TIME office, not by email.</span></div>
        <PasswordField autoComplete="new-password" required minLength={MIN_PASSWORD} maxLength={128} hint={`At least ${MIN_PASSWORD} characters.`} />
        <button className="btn lg" type="submit">Create account</button>
      </form>
      <p className="small muted">Already registered? <Link href={next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in"}>Sign in</Link>.</p>
    </div>
    </AuthShell>
  );
}
