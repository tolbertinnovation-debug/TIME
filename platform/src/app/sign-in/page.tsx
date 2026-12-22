import Link from "next/link";
import { redirect } from "next/navigation";
import { signInAction } from "@/app/actions";
import { safeNext } from "@/lib/action-helpers";
import { AuthShell } from "@/components/auth-shell";
import { Notices } from "@/components/notice";
import { Icon } from "@/components/icons";
import { PasswordField } from "@/components/password-field";
import { getCurrentUser } from "@/lib/session";

export const metadata = { title: "Sign in" };

export default async function SignIn({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const next = safeNext(params.next);
  if (await getCurrentUser()) redirect(next ?? "/dashboard");
  return (
    <AuthShell>
    <div className="card auth-card stack">
      <div className="auth-head">
        <h1>Welcome back</h1>
        <p className="muted">Sign in to continue learning.</p>
      </div>
      <Notices params={params} />
      <form className="form" action={signInAction}>
        {next && <input type="hidden" name="next" value={next} />}
        <div className="field">
          <label htmlFor="email">Email address or phone number</label>
          <div className="input-icon">
            <Icon name="user" size={19} />
            <input id="email" name="email" type="text" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required placeholder="0777 123 456 or your email" defaultValue={typeof params.email === "string" ? params.email : ""} />
          </div>
        </div>
        <PasswordField autoComplete="current-password" required placeholder="Your password" />
        <p className="auth-forgot small"><a href="https://www.timeliberia.org/contact">Forgot your password? Ask the TIME office</a></p>
        <button className="btn lg" type="submit">Sign in</button>
      </form>
      <div className="auth-divider"><span>New to TIME Learning?</span></div>
      <Link className="btn ghost lg" href={next ? `/sign-up?next=${encodeURIComponent(next)}` : "/sign-up"}>Create an account</Link>
      <p className="small muted get-app">On Android? <a href="https://www.timeliberia.org/app">Get the TIME Learning app</a>.</p>
    </div>
    </AuthShell>
  );
}
