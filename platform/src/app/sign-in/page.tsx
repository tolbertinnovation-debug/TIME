import Link from "next/link";
import { redirect } from "next/navigation";
import { signInAction } from "@/app/actions";
import { safeNext } from "@/lib/action-helpers";
import { AuthShell } from "@/components/auth-shell";
import { Notices } from "@/components/notice";
import { getCurrentUser } from "@/lib/session";

export const metadata = { title: "Sign in" };

export default async function SignIn({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const next = safeNext(params.next);
  if (await getCurrentUser()) redirect(next ?? "/dashboard");
  return (
    <AuthShell>
    <div className="card auth-card stack">
      <h1>Sign in</h1>
      <Notices params={params} />
      <form className="form" action={signInAction}>
        {next && <input type="hidden" name="next" value={next} />}
        <div className="field"><label htmlFor="email">Email address or phone number</label><input id="email" name="email" type="text" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required defaultValue={typeof params.email === "string" ? params.email : ""} /></div>
        <div className="field"><label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="current-password" required /></div>
        <button className="btn" type="submit">Sign in</button>
      </form>
      <p className="small muted">New to TIME Learning? <Link href={next ? `/sign-up?next=${encodeURIComponent(next)}` : "/sign-up"}>Create an account</Link>.</p>
      <p className="small muted get-app">On Android? <a href="https://www.timeliberia.org/app">Get the TIME Learning app</a>.</p>
    </div>
    </AuthShell>
  );
}
