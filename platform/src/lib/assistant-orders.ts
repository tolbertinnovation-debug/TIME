// Understands plain orders ("Tell my class to bring notebooks on Saturday") without Grandpa AI, so a
// task opens its form at once and works even when Grandpa AI is away or answers with steps instead.
// Grandpa AI is then asked only for the words of a message or lesson.
import type { Role } from "./permissions";
import { TASKS, type TaskAsk, type TaskKind } from "./assistant-tasks";

export type Wordy = "send_message" | "announce_class" | "announce_community" | "write_lesson" | "create_assessment";
// Where each of these keeps its words.
export const WORDS_IN: Record<Wordy, string> = { send_message: "message", announce_class: "message", announce_community: "message", write_lesson: "text", create_assessment: "instructions" };
export const isWordy = (kind: TaskKind): kind is Wordy => kind in WORDS_IN;

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH = new RegExp(`\\b(${MONTHS.join("|")})\\s+(20\\d\\d)\\b`, "i");
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const tidy = (s: string | undefined) => (s ?? "").replace(/^["“”'\s]+|["“”'\s.!?]+$/g, "");
const capital = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const iso = (d: Date) => d.toISOString().slice(0, 10);

// "Saturday at 10", "tomorrow 2pm", "January 9 at 10:30". Liberia keeps the same time as UTC all year.
export function whenIn(text: string, now = new Date()): { date: string; time: string } {
  const t = text.toLowerCase();
  const add = (days: number) => iso(new Date(now.getTime() + days * 86_400_000));
  let date = /\b20\d\d-\d\d-\d\d\b/.exec(t)?.[0] ?? "";
  const names = MONTHS.map((m) => `${m}|${m.slice(0, 3)}`).join("|");
  const monthFirst = new RegExp(`\\b(${names})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(20\\d\\d))?`).exec(t);
  const dayFirst = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${names})\\b(?:,?\\s+(20\\d\\d))?`).exec(t);
  const [month, day, year] = monthFirst ? [monthFirst[1], monthFirst[2], monthFirst[3]] : dayFirst ? [dayFirst[2], dayFirst[1], dayFirst[3]] : [];
  if (!date && month && day) {
    const m = MONTHS.findIndex((n) => n.startsWith(month.slice(0, 3)));
    const on = (y: number) => new Date(Date.UTC(y, m, Number(day)));
    let d = on(Number(year) || now.getUTCFullYear());
    if (!year && iso(d) < iso(now)) d = on(now.getUTCFullYear() + 1);
    if (d.getUTCMonth() === m) date = iso(d);
  }
  if (!date && /\btoday\b|\btonight\b/.test(t)) date = add(0);
  if (!date && /\btomorrow\b/.test(t)) date = add(1);
  if (!date) {
    const d = DAYS.findIndex((n) => new RegExp(`\\b${n}\\b`).test(t));
    if (d >= 0) date = add((d - now.getUTCDay() + 7) % 7 || 7);
  }
  let time = "";
  const clock = /\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m|p\.m)\b/.exec(t) ?? /\b(?:at|by|from)\s+(\d{1,2})(?:[:.](\d{2}))?(?!\d|\s*(?:marks|students|places|people))\b/.exec(t) ?? /\b(\d{1,2}):(\d{2})\b/.exec(t);
  if (clock) {
    let h = Number(clock[1]);
    const half = clock[3]?.[0];
    if (half === "p" && h < 12) h += 12;
    else if (half === "a" && h === 12) h = 0;
    // "at 2" for a class means the afternoon.
    else if (!half && h >= 1 && h <= 6 && !/^0/.test(clock[1])) h += 12;
    if (h < 24 && Number(clock[2] ?? 0) < 60) time = `${String(h).padStart(2, "0")}:${clock[2] ?? "00"}`;
  } else if (/\bnoon\b/.test(t)) time = "12:00";
  return { date, time };
}
const moment = (text: string, now: Date) => { const w = whenIn(text, now); return w.date && w.time ? `${w.date}T${w.time}` : ""; };

const POLITE = /^(?:(?:hello|hi|hey|good (?:morning|afternoon|evening))[,!. ]+)?(?:(?:grandpa(?: ai)?|assistant)[,!. ]+)?(?:(?:please|kindly|now|ok(?:ay)?|can you|could you|would you|will you|i want you to|i want to|i need you to|i need to|i would like you to|i would like to|i'd like to|help me(?: to)?|let us|let's|go ahead and|just)[, ]+)*/i;
const QUESTION = /^(?:how|what|why|when|who|whom|where|which|can i|may i|should|is|are|am|do|does|did|has|have|tell me|show me|explain|remind me|summari[sz]e)\b/i;
// Two orders in one: Grandpa AI is better at taking those apart.
export const severalOrders = (q: string) => /\b(?:and|then)\s+(?:also\s+|then\s+)?(?:assign|add|create|post|send|open|close|tell|schedule|announce|(?:save|write|make)\s+(?:a|an|another))\b/i.test(q);

const classIn = (q: string) => {
  const m = /\b(?:for|to|in|of)\s+(?:my|our|the)\s+(.+?)\s+(?:class|students)\b/i.exec(q) ?? /\bstudents\s+(?:in|of)\s+(?:my\s+|the\s+)?(.+?)(?=\s+(?:about|that|to|on|at|by|class|course)\b|[,.;]|$)/i.exec(q);
  return tidy(m?.[1]).slice(0, 120);
};
const topicIn = (q: string) => tidy(/\b(?:about|called|named|titled|on(?! (?:mon|tues|wednes|thurs|fri|satur|sun)day))\s+(.+?)(?=\s+(?:for (?:my|our|the)|and (?:save|post|add|keep|make)|with (?:this|these|the)|using|due|on (?:mon|tues|wednes|thurs|fri|satur|sun)day|at \d|by \w+day)\b|[,;]|\.(?:\s|$)|$)/i.exec(q)?.[1]).slice(0, 110);
// "to bring their notebooks" becomes "bring your notebooks".
const toReader = (s: string) => s.replace(/\btheir\b/gi, "your").replace(/\bthemselves\b/gi, "yourselves").replace(/\bthey\b/gi, "you").replace(/\bthem\b/gi, "you");

const GROUPS: [RegExp, string][] = [
  [/^(?:all |the |every )*(?:lecturers?|teachers?|instructors?)$/i, "All lecturers"], [/^(?:all |the |every )*(?:study cent(?:re|er) )?facilitators?$/i, "facilitators"],
  [/^(?:all |the |every )*(?:staff(?: members?)?|workers)$/i, "All staff"], [/^(?:all |the |every )*students?$/i, "All students"], [/^(?:the |all )*(?:office|office staff|administration)$/i, "office"],
];
const EVERYONE = /^(?:everyone|everybody|all|the (?:whole )?(?:time )?community|(?:the )?whole (?:school|institute)|all of (?:us|time))(?: at time| in time)?$/i;
const CLASS = /\bclass\b|^(?:my|our) students$|\bstudents (?:in|of)\b/i;

// Someone is to be told something.
function telling(q: string, role: Role): TaskAsk | null {
  let who = "", link = "", rest = "";
  const tell = /^(?:tell|inform|remind|notify|ask|message|alert)\s+(.+?)\s+(to|that|about|of|saying)[\s:,]+(.+)$/i.exec(q);
  const send = /^(?:send|write|post|make|give|share|put|draft)\s+(?:(?:a|an|the|this|short|polite|quick|kind|friendly|new|class|group|fee|welcome|\s)*)\s*(?:message|reminder|announcement|notice|note|text)\s+(?:to|for|in)\s+(.+?)(?:\s+(about|that|saying|to|reminding (?:them|you|everyone) (?:to|that|about)|on)[\s:,]+(.+))?$/i.exec(q);
  const announce = /^announce\s+(?:to\s+(.+?)\s+)?(that|about|saying)[\s:,]+(.+)$/i.exec(q);
  if (tell) [, who, link, rest] = tell;
  else if (send) [, who, link = "", rest = ""] = send;
  else if (announce) { [, who = "everyone", link, rest] = announce; }
  else return null;
  who = tidy(who);
  link = link.toLowerCase().split(" ").at(-1)!;
  if (/^(?:me|us|it|new\b.*)$/i.test(who)) return null;
  const topic = tidy(rest);
  const heading = capital(toReader(topic)).slice(0, 110);
  const message = link === "saying" ? capital(tidy(rest)) : "";
  const args = (more: Record<string, string>) => Object.fromEntries(Object.entries({ ...more, message }).filter(([, v]) => v));
  // "everyone in the QuickBooks course" is that class, not all of TIME.
  const part = /^(?:everyone|everybody|all)(?: the)?(?: students| people)? (?:in|of|taking|doing|on) (?!time$)(?:my |our |the )?(.+?)(?: class| course)?$/i.exec(who);
  if (part) who = /^(?:class|course)$/i.test(part[1]) ? "my class" : `${part[1]} class`;
  if (EVERYONE.test(who)) return { kind: "announce_community", args: args({}) };
  if (CLASS.test(who)) {
    const cls = /^(?:my|our) (?:class|students)$/i.test(who) ? "" : who.replace(/^(?:my|our|the)\s+/i, "").replace(/\b(?:students (?:in|of)|class)\b/gi, "").trim();
    if (TASKS.announce_class.allowed(role)) return { kind: "announce_class", args: args({ class: cls, title: heading }) };
    return { kind: "send_message", args: args({ to: `Students in ${cls}`.trim() }) };
  }
  return { kind: "send_message", args: args({ to: GROUPS.find(([p]) => p.test(who))?.[1] ?? who.slice(0, 100) }) };
}

const NEW = "(?:create|add|make|start|set up|open|schedule|plan|prepare|write|draft|give|set|post)";
const begins = (q: string, thing: string) => new RegExp(`^${NEW}\\s+(?:[\\w'-]+\\s+){0,5}?(?:${thing})\\b`, "i").test(q);

export function readOrder(question: string, role: Role, now = new Date()): TaskAsk | null {
  const q = question.trim().replace(/\s+/g, " ").replace(POLITE, "");
  if (!q || QUESTION.test(q)) return null;
  const task = (kind: TaskKind, args: Record<string, string>): TaskAsk | null => (TASKS[kind].allowed(role) ? { kind, args: Object.fromEntries(Object.entries(args).filter(([, v]) => v)) } : null);
  const month = MONTH.exec(q)?.[0] ?? "";
  const intake = capital(month);

  if (/^(?:create|add|make|start|set up)\s+(?:a|an|the|one|new|\s)*(?:new|trial|test|practice|demo)?\s*course\b/i.test(q)) {
    const lecturer = tidy(/\b(?:make|assign|with)\s+(.{2,60}?)\s+(?:as\s+)?(?:the|a|its|as)?\s*(?:lecturer|teacher)\b/i.exec(q)?.[1]);
    return task("create_practice_course", { title: tidy(/\b(?:named?|called|titled)\s+["“]?(.+?)["”]?(?=\s+(?:and|for|with|in|on|to)\b|[,.;]|$)/i.exec(q)?.[1]), lecturer, intake });
  }
  const apps = /^(open|close)\s+(?:the\s+)?applications?\s+(?:for|to|of)\s+(.+)$/i.exec(q) ?? /^(open|close)\s+(.+?)\s+(?:for|to)\s+(?:new\s+)?applications?$/i.exec(q);
  if (apps) return task("set_applications", { class: tidy(apps[2]), status: /open/i.test(apps[1]) ? "open" : "closed" });
  const assign = /^(?:assign|put)\s+(.+?)\s+(?:as\s+(?:the\s+|a\s+)?(?:lecturer|facilitator|teacher)\s+)?(?:to|on|for|of|in)\s+(.+)$/i.exec(q);
  if (assign) return task("assign_staff", { person: tidy(assign[1]), class: tidy(assign[2]) });
  const post = /^make\s+(.+?)\s+(?:a|an|the)\s+(lecturer|facilitator|study centre facilitator)\b(?:\s+(?:of|for|in)\s+(.+))?$/i.exec(q);
  if (post) return post[3] ? task("assign_staff", { person: tidy(post[1]), class: tidy(post[3]) }) : task("give_teaching_role", { person: tidy(post[1]), role: post[2].toLowerCase() });

  const told = telling(q, role);
  if (told) return TASKS[told.kind].allowed(role) ? told : null;

  if (begins(q, "lesson") && !/\b(?:to|in|into) (?:my|the|this|that)\s+(?:\w+\s+)?lesson\b/i.test(q) && !/\blesson (?:plan|note)/i.test(q)) return task("write_lesson", { title: capital(topicIn(q)), class: classIn(q), kind: /\bpractical lesson/i.test(q) ? "practical" : "", draft: /\bdraft\b/i.test(q) ? "yes" : "" });
  if (begins(q, "assignment|quiz|test|midterm|exam|assessment") && !/\bquestions?\b/i.test(q)) {
    const topic = topicIn(q);
    const sort = /\bquiz\b/i.test(q) ? "Quiz" : /\bassignment\b/i.test(q) ? "Assignment" : /\bmid-?term\b/i.test(q) ? "Midterm" : /\bfinal\b/i.test(q) ? "Final examination" : "Test";
    const part = { Quiz: "continuous", Test: "continuous", Assignment: "assignment", Midterm: "midterm", "Final examination": "final" }[sort]!;
    return task("create_assessment", { class: classIn(q), title: topic ? `${sort}: ${topic}` : sort, part, type: sort === "Quiz" ? "quiz" : "written", marks: /\b(\d{1,3})\s*marks?\b/i.exec(q)?.[1] ?? "", due: moment(q, now) });
  }
  if (begins(q, "session|live class|online class meeting|practical") && !/\bcourse\b/i.test(q)) {
    const kind = /\bpractical\b/i.test(q) ? "practical" : /\b(?:online|live)\b/i.test(q) ? "online" : "";
    const topic = topicIn(q);
    return task("add_session", { class: classIn(q), title: topic ? capital(topic) : kind === "practical" ? "Practical session" : kind ? "Online class" : "", kind, when: moment(q, now), link: /https:\/\/\S+/i.exec(q)?.[0] ?? "" });
  }
  if (/^(?:create|add|set up|start)\s+(?:a|an|the|new|weekday|saturday|online|blended|\s)*class\b/i.test(q)) {
    return task("create_class", {
      course: tidy(/\bclass\s+(?:for|of|in)\s+(.+?)(?=\s+(?:for|in|on|with|and|starting|at)\b|[,.;]|$)/i.exec(q)?.[1]),
      intake, schedule: /\b(weekday|saturday)/i.exec(q)?.[1] ?? "", study: /\b(online|blended)\b/i.exec(q)?.[1] ?? "",
    });
  }
  if (begins(q, "intake")) return task("create_intake", { name: intake });
  const centre = /\bstudy cent(?:re|er)\b\s*(?:called|named|in|at|for)?\s*(.*)$/i.exec(q);
  if (centre && begins(q, "study cent(?:re|er)")) {
    const county = /\bin\s+([\w ]+?)(?:\s+county)?$/i.exec(centre[1])?.[1] ?? /([\w ]+?)\s+county\b/i.exec(centre[1])?.[1] ?? "";
    return task("create_centre", { name: tidy(centre[1].replace(/\s+in\s+[\w ]+$/i, "")), county: capital(tidy(county)) });
  }
  return null;
}

// Files were attached: they go to the first lesson task, and one is opened if there is none.
export function lessonTaskFor(question: string, tasks: TaskAsk[], role: Role): TaskAsk[] {
  if (!TASKS.write_lesson.allowed(role) || tasks.some((t) => t.kind === "write_lesson" || t.kind === "add_to_lesson")) return tasks;
  const existing = /\b(?:to|in|into)\s+(?:the|my|this|that)\s+(?:draft\s+|existing\s+)?lesson\b(?:\s+(?:called|named|about|on|titled))?\s*(.*)/i.exec(question);
  if (existing) return [{ kind: "add_to_lesson", args: { lesson: tidy(existing[1]) } }, ...tasks];
  const title = capital(topicIn(question));
  return [{ kind: "write_lesson", args: title ? { title } : {} }, ...tasks];
}

// The words Grandpa AI wrote, or null when it talked about itself instead of writing.
export function usableWords(text: string): string | null {
  const clean = text.replace(/^\s*```\w*\n?|```\s*$/g, "").replace(/^[ \t]*\[[^\]\n]*\][ \t]*$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
  if (clean.length < 10 || /\bTASK\b\s*\{/.test(clean)) return null;
  return /\b(?:I (?:cannot|can't|can not|am unable|am not able|do not have (?:access|the ability))|as an AI|from here)\b/i.test(clean.slice(0, 250)) ? null : clean;
}

// Simple words made from the order itself, for when Grandpa AI cannot help.
export function plainWords(kind: Wordy, question: string): string {
  if (kind === "write_lesson" || kind === "create_assessment") return "";
  const m = /\b(to|that|about)\s+(?!all\b|my\b|our\b|the class\b|every)(.+)$/i.exec(question.replace(/^.*?\b(?:lecturers|students|class|staff|everyone|everybody|facilitators|community)\b/i, ""));
  const topic = toReader(tidy(m?.[2]));
  if (!topic) return "";
  const line = { to: `Please ${topic}.`, that: `${capital(topic)}.`, about: `This message is about ${topic}.` }[m![1].toLowerCase()]!;
  return `${kind === "announce_class" ? "Dear class" : "Dear all"},\n\n${line}\n\nThank you.`;
}
