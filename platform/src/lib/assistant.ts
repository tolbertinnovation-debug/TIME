// The website chat's second opinion. The chat on the public website answers from TIME Inc.'s approved
// answers first; only a question those cannot answer comes here, and is passed to Grandpa AI together
// with the approved answers, so what it says about TIME Inc. comes from TIME Inc.'s own words.
// The key stays on the server: the website never sees it.
import { createHash } from "node:crypto";
import { z } from "zod";

export const WEBSITE_ORIGIN = "https://www.timeliberia.org";
// The website answers at www.timeliberia.org; timeliberia.org forwards there, and the old GitHub Pages copy still works.
export const WEBSITE_ORIGINS = [WEBSITE_ORIGIN, "https://timeliberia.org", "https://tolbertinnovation-debug.github.io"];
export const DATA_URL = "https://www.timeliberia.org/data/";
export const GRANDPA_URL = "https://libgrandpaai.com/v1";

// How much one visitor (and the whole website) may ask, so a busy day or a misuse cannot run up the bill.
export const LIMITS = { perTenMinutes: 6, perDay: 25, websitePerDay: 400 };
// Staff using the assistant inside the platform are counted separately, by account.
export const STAFF_LIMITS = { perTenMinutes: 20, perDay: 120 };
export const STAFF_PREFIX = "staff:";

export const askSchema = z.object({
  question: z.string().trim().min(2).max(300),
  // The last few turns, so a follow-up such as "and how much is it?" makes sense.
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().trim().min(1).max(600) }))
    .max(6)
    .default([]),
});
export type Ask = z.infer<typeof askSchema>;

// Only the TIME Inc. website may use this from a browser (and a local copy while it is being worked on).
export function allowedOrigin(origin: string | null, production: boolean): string | null {
  if (!origin) return null;
  if (WEBSITE_ORIGINS.includes(origin)) return origin;
  if (!production && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin;
  return null;
}

// A visitor is counted by a one-way code made from their network address, never the address itself.
export function visitorCode(ip: string, secret: string): string {
  return createHash("sha256").update(`${secret}:assistant:${ip}`).digest("hex").slice(0, 32);
}

export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}

export type Facts = {
  intents?: { id?: string; answer?: string[] }[];
};
export type Knowledge = {
  passages?: { u: string; p: string; h: string; t: string }[];
  courses?: { n: string; g: string; l?: string; u?: string }[];
};

// Grandpa AI takes at most 8,000 characters in one message and 24,000 in a request; these leave room.
export const MESSAGE_MAX = 7800;
export const REQUEST_MAX = 23000;

// The approved answers, one block per topic.
export function factBlocks(facts: Facts | null): string[] {
  return (facts?.intents ?? [])
    .filter((i) => Array.isArray(i.answer) && i.answer.length)
    .map((i) => `[${i.id ?? "topic"}]\n${i.answer!.join("\n")}`);
}

// Packs blocks into as few messages as possible, each under the size limit.
export function pack(blocks: string[], max = MESSAGE_MAX): string[] {
  const out: string[] = [];
  let current = "";
  for (const raw of blocks) {
    const block = raw.length > max ? raw.slice(0, max) : raw;
    if (current && current.length + 2 + block.length > max) { out.push(current); current = ""; }
    current = current ? `${current}\n\n${block}` : block;
  }
  if (current) out.push(current);
  return out;
}

const STOP = new Set(("the and for are you your can how what when where which who why with from this that have has does did " +
  "about want would like need know tell please there their them they our out any all get give time inc into will also more " +
  "than then just much many some very was were been being here hello thanks thank").split(" "));

function terms(text: string): string[] {
  const words = text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[a-z0-9]+/g) ?? [];
  return [...new Set(words.filter((w) => w.length > 2 && !STOP.has(w)).map((w) => (w.length > 4 ? w.replace(/(ing|es|s)$/, "") : w)))];
}

// The courses, then the parts of the website that best match the question, within one message.
export function websiteText(knowledge: Knowledge | null, query: string, max = MESSAGE_MAX): string {
  if (!knowledge) return "";
  const courses = (knowledge.courses ?? []).map((c) => `- ${c.n} (${c.g})${c.l ? `, lecturer: ${c.l}` : ""}`);
  let text = courses.length ? `Courses on offer:\n${courses.join("\n")}` : "";
  const wanted = terms(query);
  if (!wanted.length) return text.slice(0, max);
  const scored = (knowledge.passages ?? [])
    .map((p) => {
      const head = ` ${terms(`${p.p} ${p.h}`).join(" ")} `, body = ` ${terms(p.t).join(" ")} `;
      const score = wanted.reduce((sum, w) => sum + (head.includes(` ${w}`) ? 3 : 0) + (body.includes(` ${w}`) ? 1 : 0), 0);
      return { p, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  const parts: string[] = [];
  for (const { p } of scored.slice(0, 8)) {
    const part = `${p.p}: ${p.h}\n${p.t.length > 900 ? `${p.t.slice(0, 900)}…` : p.t}`;
    if ((text.length + parts.join("\n\n").length + part.length + 40) > max) continue;
    parts.push(part);
  }
  if (parts.length) text = `${text}${text ? "\n\n" : ""}From the website:\n\n${parts.join("\n\n")}`;
  return text.slice(0, max);
}

export function instructions(): string {
  return [
    "You are the TIME Assistant on the website of TIME Inc. (Technical Institute for Many Empowerment), a teacher-training and skills institute in Liberia, registered in 2021.",
    "You help every visitor with any question, like a warm, well-informed member of the admissions team. Visitors are mostly future students, parents and partners.",
    "Answer in clear, simple English, kindly and briefly: at most about 120 words, in plain sentences, no headings, tables or markdown.",
    "Your main job is to help people learn about TIME Inc. and enrol: programs and courses, who they suit, fees and payment, intake dates and deadlines, how to apply (online with the Apply button, or in person), class times, the campus, lecturers, accreditation and outreach.",
    "For anything about TIME Inc., use ONLY the official facts and website text in the system messages. If the answer is not there, say you are not sure and suggest asking the TIME Inc. team on WhatsApp. Never guess or invent fees, dates, names, phone numbers, places or promises.",
    "Greetings, small talk and general questions (study tips, careers, teaching, general knowledge) are welcome: answer briefly and helpfully, and where it fits naturally, mention how TIME Inc. can help them, for example a matching program or the next intake.",
    "When someone seems interested in studying, end with one helpful next step (such as applying before the deadline). Buttons for applying and for WhatsApp appear under your answer, so do not write web addresses.",
    "Do not do a student's graded work for them. Decline anything unsafe or harmful. Never ask for passwords, card numbers or ID numbers.",
  ].join("\n");
}

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

const size = (messages: ChatMessage[]) => messages.reduce((n, m) => n + m.content.length, 0);

export function messagesFor(ask: Ask, facts: Facts | null, knowledge: Knowledge | null): ChatMessage[] {
  const history = ask.history.map((h) => ({ role: h.role, content: h.text }) as ChatMessage);
  // The conversation must end with the visitor's question.
  while (history.length && history[history.length - 1].role === "user") history.pop();
  const factParts = pack(factBlocks(facts), MESSAGE_MAX - 60).slice(0, 2);
  const system: ChatMessage[] = [
    { role: "system", content: instructions() },
    ...(factParts.length
      ? factParts.map((part, i) => ({ role: "system" as const, content: `Official facts from TIME Inc.${factParts.length > 1 ? ` (part ${i + 1})` : ""}:\n${part}` }))
      : [{ role: "system" as const, content: "The official facts could not be loaded just now: for anything about TIME Inc., suggest asking the team on WhatsApp." }]),
  ];
  const lastUser = [...ask.history].reverse().find((h) => h.role === "user")?.text ?? "";
  const question: ChatMessage = { role: "user", content: ask.question };
  // Older turns go first if the request would be too long, then some of the website text.
  while (history.length && size([...system, ...history, question]) + MESSAGE_MAX > REQUEST_MAX) history.shift();
  const room = Math.min(MESSAGE_MAX, REQUEST_MAX - size([...system, ...history, question]) - 40);
  const site = room > 500 ? websiteText(knowledge, `${ask.question} ${lastUser}`, room) : "";
  if (site) system.push({ role: "system", content: site });
  return [...system, ...history, question];
}

// What comes back is shown as plain text, so markdown marks are removed and the length is capped.
export function cleanAnswer(text: unknown, max = 1500): string | null {
  if (typeof text !== "string") return null;
  const clean = text
    .replace(/\r/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(^|\s)[*_](\S[^*_]*?)[*_](?=\s|[.,!?]|$)/g, "$1$2")
    .replace(/^[ \t]*[*-][ \t]+/gm, "• ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!clean) return null;
  return clean.length > max ? `${clean.slice(0, max - 3).trimEnd()}…` : clean;
}

export type GrandpaResult = { answer: string; raw: string } | { reason: "off" | "busy" | "unavailable" };

// One call to Grandpa AI. The key is read on the server and never leaves it.
// raw: also what was written before it was tidied, for reading tasks out of it.
export async function askGrandpa(messages: ChatMessage[], { maxTokens = 400, maxChars = 1500, seconds = 25 } = {}): Promise<GrandpaResult> {
  const key = process.env.GRANDPA_API_KEY;
  if (!key) return { reason: "off" };
  try {
    const res = await fetch(`${process.env.GRANDPA_API_URL || GRANDPA_URL}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "grandpa-ai", messages, max_tokens: maxTokens, temperature: 0.3, grandpa: { persona: "general", language: "english" } }),
      signal: AbortSignal.timeout(seconds * 1000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      // The error code (never the key) goes to the server log, to tell "credit used up" from an outage.
      console.error("Grandpa AI:", res.status, data?.error?.code ?? "");
      return { reason: res.status === 429 ? "busy" : "unavailable" };
    }
    const answer = cleanAnswer(data?.choices?.[0]?.message?.content, maxChars);
    return answer ? { answer, raw: String(data.choices[0].message.content) } : { reason: "unavailable" };
  } catch (error) {
    console.error("Grandpa AI:", error instanceof Error ? error.name : "error");
    return { reason: "unavailable" };
  }
}
