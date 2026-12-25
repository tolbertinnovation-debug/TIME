// Reaches the TIME app on people's phones, also when it is closed: calls and new messages, through Google's Firebase Cloud
// Messaging. Google is told only the id of the call or chat: the app then asks the platform
// who it is. Without the two settings, people are told only while the platform is open.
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

type Phone = { id: string; token: string };
const inUse = (userIds: string[]) => ({ userId: { in: userIds }, expiresAt: { gt: new Date() }, user: { status: "ACTIVE" as const } });

async function tell(s: NonNullable<ReturnType<typeof settings>>, phones: { phone: Phone; news: Record<string, string> }[], ttl: string) {
  if (!phones.length) return;
  const token = await accessToken(s.account);
  const server = process.env.FIREBASE_TEST_SERVER ?? "https://fcm.googleapis.com";
  const gone: string[] = [];
  const send = async ({ phone, news }: (typeof phones)[number]) => {
    const res = await fetch(`${server}/v1/projects/${s.account.projectId}/messages:send`, {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ message: { token: phone.token, data: news, android: { priority: "HIGH", ttl } } }),
    }).catch(() => null);
    // The app was removed from that phone.
    if (res?.status === 404) gone.push(phone.id);
  };
  // A message to a whole class can mean hundreds of phones: some at a time.
  for (let i = 0; i < phones.length; i += 100) await Promise.all(phones.slice(i, i + 100).map(send));
  if (gone.length) await prisma.pushDevice.deleteMany({ where: { id: { in: gone } } });
}

export async function ringPhones(userIds: string[], news: CallNews) {
  const s = settings();
  if (!s || !userIds.length) return;
  try {
    const phones = await prisma.pushDevice.findMany({ where: { session: inUse(userIds) }, select: { id: true, token: true } });
    // Worth nothing once the call has stopped ringing, so a phone that is off does not get it late.
    await tell(s, phones.map((phone) => ({ phone, news })), "45s");
  } catch (e) {
    // A call goes on without ringing; System health shows that the settings do not work.
    console.error("Phones could not be rung:", e instanceof Error ? e.message : e);
  }
}

// New messages: "chat" is a private or group conversation, "room" a class chat. The app asks the
// platform who wrote (api/messages/news); Google learns neither names nor words.
export type MessageNews = { userId: string; type: "chat" | "room"; id: string };

export async function alertPhones(news: MessageNews[]) {
  const s = settings();
  if (!s || !news.length) return;
  try {
    const session = inUse(news.map((n) => n.userId));
    const phones = await prisma.pushDevice.findMany({ where: { messages: true, session: { ...session, user: { ...session.user, pushMessages: true } } }, select: { id: true, token: true, session: { select: { userId: true } } } });
    const mine = new Map(news.map((n) => [n.userId, n]));
    await tell(s, phones.map(({ session: { userId }, ...phone }) => ({ phone, news: { type: mine.get(userId)!.type, id: mine.get(userId)!.id } })), "86400s");
  } catch (e) {
    console.error("Phones could not be told of a message:", e instanceof Error ? e.message : e);
  }
}

export async function pushHealth(): Promise<"off" | "ok" | "failing"> {
  if (!process.env.FIREBASE_APP_CONFIG && !process.env.FIREBASE_SERVICE_ACCOUNT) return "off";
  const s = settings();
  return s ? accessToken(s.account).then(() => "ok" as const, () => "failing" as const) : "failing";
}
