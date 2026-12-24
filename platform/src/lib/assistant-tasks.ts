// The tasks the TIME Assistant can prepare. It never does one by itself: it fills in a form, the
// person checks it and presses the button, and the platform's own actions do the work under that
// person's permissions. Kept apart from the database code so it can be tested on its own.
import { can, type Role } from "./permissions";

export type TaskKind =
  | "give_teaching_role" | "create_practice_course" | "create_class" | "assign_staff" | "set_applications" | "create_intake" | "create_centre"
  | "announce_class" | "add_session" | "write_lesson" | "add_to_lesson" | "create_assessment" | "send_message" | "announce_community";
export type TaskAsk = { kind: TaskKind; args: Record<string, string> };

type About = { title: string; button: string; args: string; allowed: (role: Role) => boolean };
const setup = (role: Role) => can(role, "setup.manage");
const teaches = (role: Role) => role === "LECTURER" || role === "ADMIN";

export const TASKS: Record<TaskKind, About> = {
  give_teaching_role: { title: "Make someone a lecturer or facilitator", button: "Give this role", args: 'person, role ("lecturer" or "facilitator")', allowed: (r) => can(r, "users.manage") },
  create_practice_course: { title: "Create a practice course", button: "Create the course", args: "title, intake, lecturer. For a new or trial course; only staff see it", allowed: setup },
  create_class: { title: "Add a class", button: "Add the class", args: 'course, intake, schedule ("weekday" or "saturday"), study ("online" or "blended"), centre, places. For a course TIME already offers', allowed: setup },
  assign_staff: { title: "Assign a lecturer or facilitator", button: "Assign", args: "person, class (course, intake and schedule together)", allowed: setup },
  set_applications: { title: "Open or close a class for applications", button: "Save", args: 'class, status ("open" or "closed")', allowed: setup },
  create_intake: { title: "Add an intake", button: "Add the intake", args: "name, start (YYYY-MM-DD), opens (YYYY-MM-DD), closes (YYYY-MM-DD)", allowed: setup },
  create_centre: { title: "Add a study centre", button: "Add the study centre", args: "name, county, address", allowed: setup },
  announce_class: { title: "Post an announcement to a class", button: "Post it", args: "class, title, message", allowed: teaches },
  add_session: { title: "Add a class session", button: "Add the session", args: 'class, title, kind ("online" or "practical"), when (YYYY-MM-DDTHH:MM, Liberia time), link', allowed: (r) => teaches(r) || r === "FACILITATOR" },
  write_lesson: { title: "Save a lesson as a draft", button: "Save the draft", args: 'class, module, title, kind ("online" or "practical"), text (the whole lesson)', allowed: teaches },
  add_to_lesson: { title: "Add files to a draft lesson", button: "Add the files", args: "lesson (its title and course). Only when they attached files and name a lesson that already exists", allowed: teaches },
  create_assessment: { title: "Set an assessment", button: "Create it", args: 'class, title, part ("continuous", "assignment", "midterm" or "final"), type ("written", "quiz" or "offline"), instructions, marks, due (YYYY-MM-DDTHH:MM)', allowed: teaches },
  send_message: { title: "Send a message", button: "Send it", args: 'to (a person\'s name, or a group such as "all lecturers"), message', allowed: (r) => r !== "STUDENT" },
  announce_community: { title: "Announce to everyone at TIME", button: "Post to everyone", args: "message", allowed: (r) => can(r, "community.announce") },
};
const KINDS = Object.keys(TASKS) as TaskKind[];
export const isTaskKind = (v: unknown): v is TaskKind => typeof v === "string" && (KINDS as string[]).includes(v);
export const tasksFor = (role: Role) => KINDS.filter((k) => TASKS[k].allowed(role));

export function taskInstructions(role: Role): string {
  return [
    "You can do tasks on the platform for this person. When they tell you to do one of the tasks below, do not explain the steps and never say you cannot do it. Reply with one short sentence, then one line for each task, in the order they must happen, written exactly like this:",
    'TASK {"task":"assign_staff","person":"Mary Doe","class":"QuickBooks March 2027 weekday"}',
    "The platform then opens a form with those details for the person to check, and it is done when they press the button. So never say that a task is already done.",
    "Use only what the person said, and leave out anything they did not say: they can fill it in. Never invent names, dates or links. For messages, announcements, lessons and instructions, write the full text yourself. Put everything on one line and write \\n for a new line inside the text.",
    "If they only ask how something is done, or ask you to write something without sending it, answer normally with no TASK line.",
    ...(teaches(role) ? ["With the + button they can attach photos, documents, videos and voice recordings for a lesson. You cannot open attached files, only see how many there are: never describe what is in them. When files are attached, use write_lesson for a new lesson, or add_to_lesson for one that already exists."] : []),
    "The tasks, with their details:",
    ...tasksFor(role).map((k) => `- ${k}: ${TASKS[k].args}`),
    "Not on this list, so explain how to do it on its own page instead: payments, refunds, marks, results, certificates, approvals, passwords, office roles and suspending accounts.",
  ].join("\n");
}

// The end of the { … } that starts at `from`, minding text in quotes.
function closing(text: string, from: number): number {
  let depth = 0, quoted = false;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === "\\") i++; else if (c === '"') quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return i;
  }
  return -1;
}

export const TASKS_AT_ONCE = 5;

// Takes the TASK lines out of what Grandpa AI wrote. Anything that is not a task this role may do is dropped.
export function readTasks(raw: string, role: Role): { text: string; tasks: TaskAsk[] } {
  const tasks: TaskAsk[] = [];
  let text = "", at = 0;
  for (const m of raw.matchAll(/(?:\bTASK\b\W{0,6}?)?(?=\{\s*"task")/g)) {
    if (m.index < at) continue;
    const start = raw.indexOf("{", m.index);
    const end = closing(raw, start);
    text += raw.slice(at, m.index);
    // Cut off before the end: nothing useful follows.
    if (end < 0) { at = raw.length; break; }
    at = end + 1;
    try {
      const data: unknown = JSON.parse(raw.slice(start, end + 1).replace(/\r/g, "").replace(/\n/g, "\\n").replace(/\t/g, " "));
      const { task, ...rest } = data as Record<string, unknown>;
      if (!isTaskKind(task) || !TASKS[task].allowed(role) || tasks.length >= TASKS_AT_ONCE) continue;
      const args = Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v === "string" || typeof v === "number").map(([k, v]) => [k.slice(0, 30), String(v).trim().slice(0, 8000)]));
      tasks.push({ kind: task, args });
    } catch { /* not readable: leave it out */ }
  }
  text += raw.slice(at);
  return { text: text.replace(/```(?:json)?/g, "").trim(), tasks };
}

// Files were attached: they go to the first lesson task, and one is opened if there is none.
export function lessonTaskFor(question: string, tasks: TaskAsk[], role: Role): TaskAsk[] {
  if (!TASKS.write_lesson.allowed(role) || tasks.some((t) => t.kind === "write_lesson" || t.kind === "add_to_lesson")) return tasks;
  const existing = /\b(?:to|in|into)\s+(?:the|my|this|that)\s+(?:draft\s+|existing\s+)?lesson\b(?:\s+(?:called|named|about|on|titled))?\s*(.*)/i.exec(question);
  if (existing) return [{ kind: "add_to_lesson", args: { lesson: tidy(existing[1]) } }, ...tasks];
  const about = /\blesson\s+(?:about|on|called|named|titled)\s+(.+?)(?=\s+(?:for|in|with|using|from)\b|[,.;]|$)/i.exec(question);
  const title = tidy(about?.[1]);
  return [{ kind: "write_lesson", args: title ? { title: title[0].toUpperCase() + title.slice(1) } : {} }, ...tasks];
}

const MONTH = /\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(20\d\d)\b/i;
const tidy = (s: string | undefined) => (s ?? "").replace(/^["“'\s]+|["”'\s.]+$/g, "");

// Plain orders the platform can read without Grandpa AI, for when it answers with steps or not at all.
export function guessTask(question: string, role: Role): TaskAsk | null {
  const q = question.trim().replace(/\s+/g, " ").replace(/^(?:please|kindly|can you|could you|i want you to|help me(?: to)?)\s+/i, "").replace(/^please\s+/i, "");
  const task = (kind: TaskKind, args: Record<string, string>): TaskAsk | null => (TASKS[kind].allowed(role) ? { kind, args: Object.fromEntries(Object.entries(args).filter(([, v]) => v)) } : null);
  const person = tidy(q.match(/\b(?:make|assign|with)\s+((?:[A-Z][\w.'-]*\s?){1,5})(?=\s*(?:the|a|as)\b)/)?.[1]);

  if (/^(?:create|add|make|start|set up)\s+(?:a|an|the|one|new|\s)*(?:new|trial|test|practice|demo)?\s*course\b/i.test(q)) {
    const title = tidy(q.match(/\b(?:named?|called|titled)\s+["“]?(.+?)["”]?(?=\s+(?:and|for|with|in|on|to)\b|[,.;]|$)/i)?.[1]);
    return task("create_practice_course", { title, lecturer: person, intake: q.match(MONTH)?.[0] ?? "" });
  }
  if (/^(?:create|add|set up)\s+(?:a|an|the|new|weekday|saturday|online|\s)*class\b/i.test(q)) {
    return task("create_class", {
      course: tidy(q.match(/\bclass\s+(?:for|of|in)\s+(.+?)(?=\s+(?:for|in|on|with|and|starting)\b|[,.;]|$)/i)?.[1]),
      intake: q.match(MONTH)?.[0] ?? "", schedule: q.match(/\b(weekday|saturday)/i)?.[1] ?? "", study: q.match(/\b(online|blended)\b/i)?.[1] ?? "",
    });
  }
  const assign = q.match(/^(?:assign|put)\s+(.+?)\s+(?:as\s+(?:the\s+|a\s+)?(?:lecturer|facilitator)\s+)?(?:to|on|for|of|in)\s+(.+)$/i);
  if (assign) return task("assign_staff", { person: tidy(assign[1]), class: tidy(assign[2]) });
  const role_ = q.match(/^make\s+(.+?)\s+(?:a|an|the)\s+(lecturer|facilitator|study centre facilitator)\b(?:\s+(?:of|for|in)\s+(.+))?$/i);
  if (role_) return role_[3] ? task("assign_staff", { person: tidy(role_[1]), class: tidy(role_[3]) }) : task("give_teaching_role", { person: tidy(role_[1]), role: role_[2] });
  return null;
}

const SKIP = new Set(["the", "a", "an", "of", "for", "in", "on", "to", "and", "class", "course", "intake", "mr", "mrs", "ms", "dr", "students"]);
export const words = (s: string) => [...new Set((s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[a-z0-9]+/g) ?? []).filter((w) => !SKIP.has(w)))];
const same = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));

// How much of what was asked for appears in a label, from 0 to 1.
export function closeness(label: string, wanted: string): number {
  const need = words(wanted), have = words(label);
  return need.length ? need.filter((w) => have.some((h) => same(h, w))).length / need.length : 0;
}

export type Option = { value: string; label: string };

// The options with the closest first, and the one meant, if it is clear. When two fit equally well
// nothing is chosen, so the person decides.
export function pick(options: Option[], wanted: string | undefined, least = 0.6): { options: Option[]; value: string } {
  if (!wanted) return { options, value: "" };
  const scored = options.map((o) => ({ o, score: closeness(o.label, wanted) })).sort((a, b) => b.score - a.score);
  const top = scored.filter((s) => s.score === scored[0]?.score);
  const exact = top.filter((s) => words(s.o.label).join(" ") === words(wanted).join(" "));
  const one = top.length === 1 ? top[0] : exact.length === 1 ? exact[0] : null;
  return { options: scored.map((s) => s.o), value: one && one.score >= least ? one.o.value : "" };
}
