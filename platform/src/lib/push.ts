// Rings the TIME app on people's phones, also when it is closed, through Google's Firebase Cloud
// Messaging. Google is told only that something happened to a call, by its id: the app then asks the
// platform who is calling. Without the two settings, calls ring only while the platform is open.
import { createSign } from "node:crypto";
import { prisma } from "./db";
import { appConfig, serviceAccount, type AppConfig, type ServiceAccount } from "./push-config";

export type CallNews = { type: "call" | "ended" | "answered"; id: string };

const settings = () => {
  const app = appConfig(process.env.FIREBASE_APP_CONFIG), account = serviceAccount(process.env.FIREBASE_SERVICE_ACCOUNT);
  return app && account && app.projectId === account.projectId ? { app, account } : null;
};

// What the app needs to connect to Firebase. These are not secrets: every Android app carries its own.
export const pushAppConfig = (): AppConfig | null => settings()?.app ?? null;

let pass: { token: string; until: number; for: string } | null = null;
async function accessToken(a: ServiceAccount): Promise<string> {
  if (pass && pass.for === a.email && pass.until > Date.now()) return pass.token;
  const now = Math.floor(Date.now() / 1000);
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const claim = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iss: a.email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: a.tokenUrl, iat: now, exp: now + 3600 })}`;
  const signed = `${claim}.${createSign("RSA-SHA256").update(claim).sign(a.key, "base64url")}`;
  const res = await fetch(a.tokenUrl, { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: signed }), signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Firebase sign-in answered ${res.status}`);
  const { access_token, expires_in } = await res.json();
  pass = { token: access_token, until: Date.now() + (Number(expires_in) - 120) * 1000, for: a.email };
  return access_token;
}

export async function ringPhones(userIds: string[], news: CallNews) {
  const s = settings();
  if (!s || !userIds.length) return;
  try {
    const phones = await prisma.pushDevice.findMany({ where: { session: { userId: { in: userIds }, expiresAt: { gt: new Date() }, user: { status: "ACTIVE" } } }, select: { id: true, token: true } });
    if (!phones.length) return;
    const token = await accessToken(s.account);
    const server = process.env.FIREBASE_TEST_SERVER ?? "https://fcm.googleapis.com";
    const gone: string[] = [];
    await Promise.all(phones.map(async (p) => {
      const res = await fetch(`${server}/v1/projects/${s.account.projectId}/messages:send`, {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(8000),
        // Worth nothing once the call has stopped ringing, so a phone that is off does not get it late.
        body: JSON.stringify({ message: { token: p.token, data: news, android: { priority: "HIGH", ttl: "45s" } } }),
      }).catch(() => null);
      // The app was removed from that phone.
      if (res?.status === 404) gone.push(p.id);
    }));
    if (gone.length) await prisma.pushDevice.deleteMany({ where: { id: { in: gone } } });
  } catch (e) {
    // A call goes on without ringing; System health shows that the settings do not work.
    console.error("Phones could not be rung:", e instanceof Error ? e.message : e);
  }
}

export async function pushHealth(): Promise<"off" | "ok" | "failing"> {
  if (!process.env.FIREBASE_APP_CONFIG && !process.env.FIREBASE_SERVICE_ACCOUNT) return "off";
  const s = settings();
  return s ? accessToken(s.account).then(() => "ok" as const, () => "failing" as const) : "failing";
}
