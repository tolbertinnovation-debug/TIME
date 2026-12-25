// Turns a task the assistant was asked for into a form with the platform's real courses, classes and
// people to choose from. Names are looked up here and are never sent to Grandpa AI.
import { classLabel } from "@/lib/academics";
import { closeness, pick, TASKS, type Option, type TaskAsk } from "@/lib/assistant-tasks";
import { prisma } from "@/lib/db";
import { groupsFor, contactsFor } from "@/lib/messages";
import { can, ROLE_LABEL, type Role } from "@/lib/permissions";
import { contactOf } from "@/lib/phone";
import type { CurrentUser } from "@/lib/session";

export type Field = { name: string; label: string; type: "text" | "textarea" | "select" | "date" | "datetime-local" | "number"; value: string; options?: Option[]; optional?: boolean; max?: number };
export type TaskForm = { title: string; button: string; fields: Field[]; note?: string };
// needs: something that must be done first, such as giving the person the Lecturer role.
export type Prepared = { form: TaskForm; needs?: TaskAsk } | { problem: string };

const text = (name: string, label: string, value = "", more: Partial<Field> = {}): Field => ({ name, label, type: "text", value: value.slice(0, more.max ?? 200), max: 200, ...more });
const long = (name: string, label: string, value = "", max = 2000): Field => ({ name, label, type: "textarea", value: value.slice(0, max), max });
const select = (name: string, label: string, options: Option[], value: string, optional = false): Field => ({ name, label, type: "select", options, value, optional });
const chosen = (options: Option[], wanted: string | undefined, otherwise = "") => pick(options, wanted).value || otherwise;
const day = (v = "") => (/^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : "");
const moment = (v = "") => (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(v) ? v.slice(0, 16).replace(" ", "T") : "");

async function classField(user: CurrentUser, wanted?: string): Promise<Field | null> {
  const mine = user.role === "LECTURER" || user.role === "FACILITATOR";
  const classes = await prisma.courseClass.findMany({
    where: { status: { not: "ENDED" }, ...(mine ? { staff: { some: { userId: user.id, role: user.role as "LECTURER" | "FACILITATOR" } } } : {}) },
    include: { course: true, intake: true }, orderBy: [{ intake: { startDate: "asc" } }, { course: { title: "asc" } }], take: 1000,
  });
  if (!classes.length) return null;
  const { options, value } = pick(classes.map((c) => ({ value: c.id, label: classLabel(c) })), wanted);
  return select("classId", "Class", options, value || (options.length === 1 ? options[0].value : ""));
}

async function intakeField(wanted?: string): Promise<Field> {
  const intakes = await prisma.intake.findMany({ where: { startDate: { gte: new Date(Date.now() - 120 * 86_400_000) } }, orderBy: { startDate: "asc" } });
  const options = intakes.map((i) => ({ value: i.id, label: i.name }));
  return select("intakeId", "Intake", options, chosen(options, wanted, wanted ? "" : options[0]?.value));
}

const teachers = async (): Promise<Option[]> =>
  (await prisma.user.findMany({ where: { status: "ACTIVE", role: { in: ["LECTURER", "FACILITATOR"] } }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true } }))
    .map((p) => ({ value: p.id, label: `${p.name} · ${ROLE_LABEL[p.role as Role]}` }));

// Accounts that could be given a teaching role: students and teaching staff, never the office.
async function candidates(name: string): Promise<Option[]> {
  const parts = name.split(/\s+/).filter((w) => w.length > 1).slice(0, 5);
  if (!parts.length) return [];
  const people = await prisma.user.findMany({
    where: { status: "ACTIVE", role: { in: ["STUDENT", "LECTURER", "FACILITATOR"] }, OR: parts.map((p) => ({ name: { contains: p, mode: "insensitive" as const } })) },
    select: { id: true, name: true, role: true, email: true, phone: true }, take: 300,
  });
  return people.map((p) => ({ p, score: closeness(p.name, name) })).sort((a, b) => b.score - a.score).slice(0, 10)
    .map(({ p }) => ({ value: p.id, label: `${p.name} · ${ROLE_LABEL[p.role as Role]} · ${contactOf(p)}` }));
}

// Someone was named to teach who does not have the role yet.
async function roleFirst(user: CurrentUser, name: string | undefined, found: string): Promise<{ needs?: TaskAsk; note?: string }> {
  if (!name || found) return {};
  const student = can(user.role, "users.manage") ? (await candidates(name)).filter((o) => closeness(o.label, name) === 1 && o.label.includes(` · ${ROLE_LABEL.STUDENT} · `)) : [];
  if (student.length) return { needs: { kind: "give_teaching_role", args: { person: name, role: "lecturer" } }, note: `${name} is not a lecturer yet.` };
  return { note: `No lecturer or facilitator was clearly matched to “${name}”. Choose from the list. Someone new must first create an account and be given the Lecturer role.` };
}

export async function prepareForm(user: CurrentUser, { kind, args: a }: TaskAsk): Promise<Prepared> {
  const { title, button } = TASKS[kind];
  const done = (fields: Field[], note?: string, needs?: TaskAsk): Prepared => ({ form: { title, button, fields, note }, needs });
  const noClass: Prepared = { problem: "There is no class you can do this for yet." };
  switch (kind) {
    case "give_teaching_role": {
      const people = await candidates(a.person ?? "");
      if (!people.length) return { problem: a.person ? `No account was found for “${a.person}”. They need to create an account on TIME Learning first.` : 'Type the person\'s full name, for example: "Make Mary Doe a lecturer".' };
      const roles = [{ value: "LECTURER", label: "Lecturer" }, { value: "FACILITATOR", label: "Study centre facilitator" }];
      return done([select("userId", "Person", people, chosen(people, a.person)), select("role", "Role", roles, /facilit/i.test(a.role ?? "") ? "FACILITATOR" : "LECTURER")],
        "Check that this is the right person: lecturers see their students' work and marks. An account has one role, so a student's own student pages close.");
    }
    case "create_practice_course": {
      const staff = (await teachers()).filter((t) => t.label.endsWith(ROLE_LABEL.LECTURER));
      const { options, value } = pick(staff, a.lecturer, 1);
      const first = await roleFirst(user, a.lecturer, value);
      return done([text("title", "Course name", a.title, { max: 100 }), await intakeField(a.intake), select("lecturerId", "Lecturer", options, value, true)],
        `${first.note ? `${first.note} ` : ""}It is not in the public list. Next, open it to add its students or make a registration link to send them.`, first.needs);
    }
    case "create_class": {
      const [courses, centres] = await Promise.all([
        prisma.course.findMany({ where: { active: true }, orderBy: { title: "asc" }, include: { program: true } }),
        prisma.studyCentre.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
      ]);
      const course = pick(courses.map((c) => ({ value: c.id, label: c.title })), a.course);
      const tracks = [{ value: "WEEKDAY", label: "Weekday afternoons" }, { value: "SATURDAY", label: "Saturdays" }];
      const places = centres.map((c) => ({ value: c.id, label: c.name }));
      return done([
        select("courseId", "Course", course.options, course.value), await intakeField(a.intake), select("track", "Schedule", tracks, chosen(tracks, a.schedule)),
        select("mode", "Study", [{ value: "BLENDED", label: "Blended" }, { value: "ONLINE", label: "Online" }], /online/i.test(a.study ?? "") ? "ONLINE" : "BLENDED"),
        select("studyCentreId", "Study centre (needed for blended)", places, chosen(places, a.centre, places[0]?.value), true),
        { ...text("capacity", "Places", /^\d+$/.test(a.places ?? "") ? a.places : ""), type: "number", optional: true },
      ]);
    }
    case "assign_staff": {
      const cls = await classField(user, a.class);
      if (!cls) return noClass;
      const { options, value } = pick(await teachers(), a.person, 1);
      const first = await roleFirst(user, a.person, value);
      return done([select("userId", "Person", options, value), cls], first.note, first.needs);
    }
    case "set_applications": {
      const cls = await classField(user, a.class);
      return cls ? done([cls, select("status", "Applications", [{ value: "OPEN", label: "Open: students can apply" }, { value: "CLOSED", label: "Closed: no new applications" }], /clos/i.test(a.status ?? "") ? "CLOSED" : /open/i.test(a.status ?? "") ? "OPEN" : "")]) : noClass;
    }
    case "create_intake":
      return done([text("name", "Name", a.name, { max: 60 }), { ...text("startDate", "Classes start", day(a.start)), type: "date" },
        { ...text("opensOn", "Applications open", day(a.opens)), type: "date", optional: true }, { ...text("registerBy", "Register by", day(a.closes)), type: "date", optional: true }],
      "On the opening date, every course gets a weekday and a Saturday class by itself.");
    case "create_centre":
      return done([text("name", "Name", a.name, { max: 80 }), text("county", "County", a.county, { max: 60 }), text("address", "Address", a.address, { optional: true })]);
    case "announce_class": {
      const cls = await classField(user, a.class);
      return cls ? done([cls, text("title", "Title", a.title, { max: 120 }), long("body", "Message to the class", a.message)], "Only the students attending this class are notified.") : noClass;
    }
    case "add_session": {
      const cls = await classField(user, a.class);
      return cls ? done([cls, text("title", "Title", a.title, { max: 120 }), select("kind", "Kind", [{ value: "ONLINE", label: "Online" }, { value: "PRACTICAL", label: "Practical" }], /practical|person|campus/i.test(a.kind ?? "") ? "PRACTICAL" : /online/i.test(a.kind ?? "") ? "ONLINE" : ""),
        { ...text("startsAt", "Date and time (Liberia)", moment(a.when)), type: "datetime-local" }, text("meetingUrl", "Meeting link (needed for online)", a.link, { max: 500, optional: true })], "The students attending this class are told at once.") : noClass;
    }
    case "write_lesson": {
      const cls = await classField(user, a.class);
      return cls ? done([cls, text("module", "Module", a.module ?? "Week 1", { max: 120 }), text("title", "Lesson title", a.title, { max: 140 }),
        select("kind", "Kind", [{ value: "ONLINE", label: "Online" }, { value: "PRACTICAL", label: "Practical" }], /practical/i.test(a.kind ?? "") ? "PRACTICAL" : "ONLINE"), select("publish", "Who can see it", [{ value: "yes", label: "Publish it to students now" }, { value: "no", label: "Keep it as a draft for now" }], /^(?:yes|true|1)$/i.test(a.draft ?? "") ? "no" : "yes"), long("body", "Lesson", a.text || (a.files ? "Open the files below and study them carefully." : ""), 20000)],
      "Read all of it carefully first, because AI can make mistakes. Published lessons reach the students attending this course at once.") : noClass;
    }
    case "add_to_lesson": {
      const mine = user.role === "ADMIN" ? {} : { staff: { some: { userId: user.id, role: "LECTURER" as const } } };
      const drafts = await prisma.lesson.findMany({ where: { module: { course: { classes: { some: mine } } } }, orderBy: { updatedAt: "desc" }, take: 300, select: { id: true, title: true, module: { select: { title: true, course: { select: { title: true, classes: { where: mine, take: 1, select: { id: true } } } } } } } });
      if (!drafts.length) return { problem: "You have no lesson yet. Ask me to write a new one." };
      const { options, value } = pick(drafts.map((l) => ({ value: `${l.module.course.classes[0].id}:${l.id}`, label: `${l.title} · ${l.module.course.title} · ${l.module.title}` })), a.lesson);
      return done([select("lesson", "Lesson", options, value || (options.length === 1 ? options[0].value : ""))], "The files go below what the lesson already has.");
    }
    case "create_assessment": {
      const cls = await classField(user, a.class);
      const parts = [{ value: "CONTINUOUS", label: "Continuous assessment" }, { value: "ASSIGNMENT", label: "Assignment" }, { value: "MIDTERM", label: "Midterm" }, { value: "FINAL", label: "Final" }];
      const kinds = [{ value: "WRITTEN", label: "Written work" }, { value: "QUIZ", label: "Quiz" }, { value: "OFFLINE", label: "Offline work" }];
      return cls ? done([cls, text("title", "Title", a.title, { max: 140 }), select("category", "Counts toward", parts, chosen(parts, a.part)), select("kind", "How students take it", kinds, chosen(kinds, a.type)),
        long("instructions", "Instructions", a.instructions, 4000), { ...text("maxScore", "Marks (not needed for a quiz)", /^\d+$/.test(a.marks ?? "") ? a.marks : ""), type: "number", optional: true },
        { ...text("dueAt", "Due", moment(a.due)), type: "datetime-local", optional: true }], "It is created as a draft: open it when students should see it.") : noClass;
    }
    case "send_message": {
      const [people, groups] = await Promise.all([contactsFor(user), groupsFor(user)]);
      const all = [...groups.map((g) => ({ value: `group:${g.key}`, label: `${g.label} (${g.count})` })), ...people.map((p) => ({ value: `to:${p.id}`, label: `${p.name} · ${p.detail}` }))];
      const { options, value } = pick(all, a.to, 1);
      return done([select("to", "To", options.slice(0, 300), value), long("body", "Message", a.message, 3000)], "A group message goes to each person privately.");
    }
    case "announce_community":
      return done([long("body", "Announcement", a.message, 1000)], "Every person with an account is notified, even those who are not in any class. For one class only, press Cancel and say “Tell my QuickBooks class that…”.");
  }
}
