import { prisma } from "@/lib/db";
import {
  FACTS_URL,
  GRANDPA_URL,
  LIMITS,
  allowedOrigin,
  askSchema,
  cleanAnswer,
  clientIp,
  factsText,
  messagesFor,
  visitorCode,
} from "@/lib/assistant";

export const dynamic = "force-dynamic";

const MINUTE = 60_000;
const production = process.env.NODE_ENV === "production" && !process.env.ASSISTANT_ALLOW_LOCAL;

function headersFor(origin: string | null): HeadersInit {
  const headers: Record<string, string> = { "Cache-Control": "no-store", Vary: "Origin" };
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return headers;
}

// "reason" tells the website what to say instead: it always offers WhatsApp when there is no answer.
function reply(origin: string | null, status: number, body: Record<string, unknown>) {
  return Response.json(body, { status, headers: headersFor(origin) });
}

// The approved answers change rarely; they are read from the website at most once an hour.
let factsCache: { text: string; at: number } | null = null;
async function officialFacts(): Promise<string> {
  if (factsCache && Date.now() - factsCache.at < 60 * MINUTE) return factsCache.text;
  try {
    const res = await fetch(process.env.ASSISTANT_FACTS_URL || FACTS_URL, { signal: AbortSignal.timeout(5000), cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    factsCache = { text: factsText(await res.json()), at: Date.now() };
  } catch {
    // Keep using the last good copy; with none, the instructions send TIME Inc. questions to WhatsApp.
    if (!factsCache) return "";
  }
  return factsCache!.text;
}

export function OPTIONS(request: Request) {
  const origin = allowedOrigin(request.headers.get("origin"), production);
  return new Response(null, { status: origin ? 204 : 403, headers: headersFor(origin) });
}

export async function POST(request: Request) {
  const origin = allowedOrigin(request.headers.get("origin"), production);
  if (!origin) return reply(null, 403, { reason: "origin" });

  const key = process.env.GRANDPA_API_KEY;
  if (!key) return reply(origin, 503, { reason: "off" });

  let body: unknown;
  try { body = await request.json(); } catch { return reply(origin, 400, { reason: "invalid" }); }
  const parsed = askSchema.safeParse(body);
  if (!parsed.success) return reply(origin, 400, { reason: "invalid" });

  // Fair shares: per visitor, and for the whole website each day.
  const now = Date.now();
  const visitor = visitorCode(clientIp(request.headers), process.env.BETTER_AUTH_SECRET ?? "");
  const [recent, today, everyone] = await Promise.all([
    prisma.assistantQuestion.count({ where: { visitor, createdAt: { gte: new Date(now - 10 * MINUTE) } } }),
    prisma.assistantQuestion.count({ where: { visitor, createdAt: { gte: new Date(now - 1440 * MINUTE) } } }),
    prisma.assistantQuestion.count({ where: { createdAt: { gte: new Date(now - 1440 * MINUTE) } } }),
  ]);
  if (recent >= LIMITS.perTenMinutes || today >= LIMITS.perDay || everyone >= LIMITS.websitePerDay) {
    return reply(origin, 429, { reason: "busy" });
  }
  await prisma.assistantQuestion.create({ data: { visitor } });
  // Old rows are only needed for the limits above.
  await prisma.assistantQuestion.deleteMany({ where: { createdAt: { lt: new Date(now - 2 * 1440 * MINUTE) } } });

  try {
    const res = await fetch(`${process.env.GRANDPA_API_URL || GRANDPA_URL}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "grandpa-ai",
        messages: messagesFor(parsed.data, await officialFacts()),
        max_tokens: 400,
        temperature: 0.3,
        grandpa: { persona: "general", language: "english" },
      }),
      signal: AbortSignal.timeout(25_000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      // The error code (never the key) goes to the server log, to tell "credit used up" from an outage.
      console.error("Grandpa AI:", res.status, data?.error?.code ?? "");
      return reply(origin, 502, { reason: res.status === 429 ? "busy" : "unavailable" });
    }
    const answer = cleanAnswer(data?.choices?.[0]?.message?.content);
    if (!answer) return reply(origin, 502, { reason: "unavailable" });
    return reply(origin, 200, { answer });
  } catch (error) {
    console.error("Grandpa AI:", error instanceof Error ? error.name : "error");
    return reply(origin, 502, { reason: "unavailable" });
  }
}
