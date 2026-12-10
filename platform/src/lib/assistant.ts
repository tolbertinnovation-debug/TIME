// The website chat's second opinion. The chat on the public website answers from TIME Inc.'s approved
// answers first; only a question those cannot answer comes here, and is passed to Grandpa AI together
// with the approved answers, so what it says about TIME Inc. comes from TIME Inc.'s own words.
// The key stays on the server: the website never sees it.
import { createHash } from "node:crypto";
import { z } from "zod";

export const WEBSITE_ORIGIN = "https://tolbertinnovation-debug.github.io";
export const FACTS_URL = "https://tolbertinnovation-debug.github.io/TIME/data/assistant.json";
export const GRANDPA_URL = "https://libgrandpaai.com/v1";

// How much one visitor (and the whole website) may ask, so a busy day or a misuse cannot run up the bill.
export const LIMITS = { perTenMinutes: 6, perDay: 25, websitePerDay: 400 };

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
  if (origin === WEBSITE_ORIGIN) return origin;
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

type Facts = {
  intents?: { id?: string; answer?: string[] }[];
  fallback?: string;
};

// The approved answers, as one plain list of facts for the instructions.
export function factsText(facts: Facts): string {
  const blocks = (facts.intents ?? [])
    .filter((i) => Array.isArray(i.answer) && i.answer.length)
    .map((i) => `[${i.id ?? "topic"}]\n${i.answer!.join("\n")}`);
  return blocks.join("\n\n").slice(0, 14000);
}

export function instructions(facts: string): string {
  return [
    "You are the TIME Assistant on the website of TIME Inc. (Technical Institute for Many Empowerment), a teacher-training and skills institute in Liberia.",
    "Visitors are mostly future students, parents and partners. Answer in clear, simple English, kindly and briefly: at most about 120 words, in plain sentences, no headings, tables or markdown.",
    "For anything about TIME Inc. itself (programs, courses, fees, dates, admissions, campus, people, contacts, accreditation), use ONLY the official facts below. If the answer is not in them, say you are not sure and suggest asking the TIME Inc. team on WhatsApp. Never guess or invent fees, dates, names, phone numbers, places or promises.",
    "You may also help with general study questions (how to prepare for teacher training, study tips, what a subject involves), but do not do a student's graded work for them.",
    "Politely decline questions that have nothing to do with TIME Inc., education or careers, and anything unsafe. Never ask for passwords, card numbers or ID numbers.",
    "Official facts from TIME Inc.:",
    facts || "(The official facts could not be loaded just now: for anything about TIME Inc., suggest asking the team on WhatsApp.)",
  ].join("\n");
}

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export function messagesFor(ask: Ask, facts: string): ChatMessage[] {
  const history = ask.history.map((h) => ({ role: h.role, content: h.text }) as ChatMessage);
  // The conversation must end with the visitor's question.
  while (history.length && history[history.length - 1].role === "user") history.pop();
  return [{ role: "system", content: instructions(facts) }, ...history, { role: "user", content: ask.question }];
}

// What comes back is shown as plain text, so markdown marks are removed and the length is capped.
export function cleanAnswer(text: unknown): string | null {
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
  return clean.length > 1500 ? `${clean.slice(0, 1497).trimEnd()}…` : clean;
}
