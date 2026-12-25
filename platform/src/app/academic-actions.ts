"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { back, firstProblem, UserProblem } from "@/lib/action-helpers";
import { classLabel } from "@/lib/academics";
import { auth } from "@/lib/auth";
import { MIN_PASSWORD } from "@/lib/auth-core";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { enrolStudent } from "@/lib/enrol";
import { openIntake, takingApplications, tellWaiting } from "@/lib/intakes";
import { notify } from "@/lib/notify";
import { can, ROLE_LABEL } from "@/lib/permissions";
import { requireUser, type CurrentUser } from "@/lib/session";
import type { Capability } from "@/lib/permissions";

// Actions never trust the page that sent them: each one checks the person's role again.
async function requireActor(capability: Capability, returnTo: string): Promise<CurrentUser> {
  const user = await requireUser();
  if (!can(user.role, capability)) back(returnTo, "error", "Your role does not allow that.");
  return user;
}

const text = (max: number, message: string) => z.string().trim().min(1, message).max(max, `Keep this under ${max} characters.`);
const optionalText = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters.`).optional();
const day = (message: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, message).transform((v) => new Date(`${v}T00:00:00Z`));
const value = (form: FormData, key: string) => { const v = form.get(key); return typeof v === "string" && v.trim() !== "" ? v : undefined; };

// ---- Intakes ----

const intakeSchema = z.object({
  name: text(60, "Give the intake a name, like March 2027."),
  startDate: day("Choose the date classes start."),
  registerBy: day("Choose a valid registration date.").optional(),
  opensOn: day("Choose a valid opening date.").optional(),
});

const datesSchema = z.object({
  registerBy: day("Choose a valid registration date.").optional(),
  opensOn: day("Choose a valid opening date.").optional(),
});

export async function createIntakeAction(form: FormData) {
  const user = await requireActor("setup.manage", "/admin/setup");
  const parsed = intakeSchema.safeParse({ name: value(form, "name"), startDate: value(form, "startDate"), registerBy: value(form, "registerBy"), opensOn: value(form, "opensOn") });
  if (!parsed.success) back("/admin/setup", "error", firstProblem(parsed.error));
  const { name, startDate, registerBy, opensOn } = parsed.data;
  if (registerBy && registerBy > startDate) back("/admin/setup", "error", "The registration date must be before classes start.");
  if (opensOn && opensOn > (registerBy ?? startDate)) back("/admin/setup", "error", "Applications must open before the registration date.");
  if (await prisma.intake.findUnique({ where: { name } })) back("/admin/setup", "error", `There is already an intake called ${name}.`);

  const intake = await prisma.intake.create({ data: { name, startDate, registerBy, opensOn } });
  await audit({ actor: user, action: "setup.intake_created", summary: `${user.name} created the ${name} intake`, entityType: "intake", entityId: intake.id });
  revalidatePath("/admin");
  back("/admin/setup", "ok", opensOn ? `The ${name} intake was created. It opens for applications by itself on its opening date.` : `The ${name} intake was created. Open it when students can apply.`);
}

export async function setIntakeStatusAction(form: FormData) {
  const user = await requireActor("setup.manage", "/admin/setup");
  const status = z.enum(["PLANNED", "OPEN", "CLOSED"]).safeParse(form.get("status"));
  const intake = await prisma.intake.findUnique({ where: { id: String(form.get("id") ?? "") } });
  if (!status.success || !intake) back("/admin/setup", "error", "That intake no longer exists.");
  if (intake.status === status.data) back("/admin/setup", "ok", "Nothing changed.");

  if (status.data === "OPEN") {
    const made = await openIntake(intake.id, user);
    revalidatePath("/admin");
    back("/admin/setup", "ok", `${intake.name} was opened for applications.${made ? ` ${made} class${made === 1 ? " was" : "es were"} added, a weekday and a Saturday class of every course. Close the ones that will not run on the Classes page.` : ""}`);
  }
  await prisma.intake.update({ where: { id: intake.id }, data: { status: status.data } });
  const word = { PLANNED: "set back to planned", OPEN: "opened for applications", CLOSED: "closed to applications" }[status.data];
  await audit({ actor: user, action: "setup.intake_status", summary: `${user.name} ${word} the ${intake.name} intake`, entityType: "intake", entityId: intake.id, meta: { from: intake.status, to: status.data } });
  revalidatePath("/admin");
  back("/admin/setup", "ok", `${intake.name} is now ${word.replace("set back to ", "")}.`);
}

export async function updateIntakeDatesAction(form: FormData) {
  const user = await requireActor("setup.manage", "/admin/setup");
  const intake = await prisma.intake.findUnique({ where: { id: String(form.get("id") ?? "") } });
  if (!intake) back("/admin/setup", "error", "That intake no longer exists.");
  const parsed = datesSchema.safeParse({ registerBy: value(form, "registerBy"), opensOn: value(form, "opensOn") });
  if (!parsed.success) back("/admin/setup", "error", firstProblem(parsed.error));
  const registerBy = parsed.data.registerBy ?? null;
  const opensOn = parsed.data.opensOn ?? null;
  if (registerBy && registerBy > intake.startDate) back("/admin/setup", "error", "The registration date must be before classes start.");
  if (opensOn && opensOn > (registerBy ?? intake.startDate)) back("/admin/setup", "error", "Applications must open before the registration date.");

  await prisma.intake.update({ where: { id: intake.id }, data: { registerBy, opensOn } });
  const show = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "none");
  await audit({ actor: user, action: "setup.intake_dates", summary: `${user.name} set the ${intake.name} intake to open ${show(opensOn)} and register by ${show(registerBy)}`, entityType: "intake", entityId: intake.id });
  revalidatePath("/admin");
  back("/admin/setup", "ok", `The dates of ${intake.name} were saved.`);
}

// ---- Study centres ----

const centreSchema = z.object({
  name: text(80, "Give the study centre a name."),
  county: text(60, "Enter the county."),
  address: optionalText(200),
});

export async function createCentreAction(form: FormData) {
  const user = await requireActor("setup.manage", "/admin/setup");
  const parsed = centreSchema.safeParse({ name: value(form, "name"), county: value(form, "county"), address: value(form, "address") });
  if (!parsed.success) back("/admin/setup", "error", firstProblem(parsed.error));
  if (await prisma.studyCentre.findUnique({ where: { name: parsed.data.name } })) back("/admin/setup", "error", "There is already a study centre with that name.");

  const centre = await prisma.studyCentre.create({ data: parsed.data });
  await audit({ actor: user, action: "setup.centre_created", summary: `${user.name} added the study centre ${centre.name}, ${centre.county}`, entityType: "study_centre", entityId: centre.id });
  back("/admin/setup", "ok", `${centre.name} was added.`);
}

// ---- Classes ----

const classSchema = z.object({
  courseId: text(200, "Choose a course."),
  intakeId: text(60, "Choose an intake."),
  track: z.enum(["WEEKDAY", "SATURDAY"], "Choose a schedule."),
  mode: z.enum(["ONLINE", "BLENDED"], "Choose online or blended."),
  studyCentreId: optionalText(60),
  capacity: z.coerce.number().int("Capacity must be a whole number.").min(1, "Capacity must be at least 1.").max(1000, "Capacity is too large.").optional(),
});

export async function createClassAction(form: FormData) {
  const user = await requireActor("setup.manage", "/admin/classes");
  const parsed = classSchema.safeParse({
    courseId: value(form, "courseId"), intakeId: value(form, "intakeId"), track: value(form, "track"), mode: value(form, "mode"),
    studyCentreId: value(form, "studyCentreId"), capacity: value(form, "capacity"),
  });
  if (!parsed.success) back("/admin/classes", "error", firstProblem(parsed.error));
  const d = parsed.data;
  const [course, intake, centre, existing] = await Promise.all([
    prisma.course.findUnique({ where: { id: d.courseId } }),
    prisma.intake.findUnique({ where: { id: d.intakeId } }),
    d.studyCentreId ? prisma.studyCentre.findUnique({ where: { id: d.studyCentreId } }) : null,
    prisma.courseClass.findUnique({ where: { courseId_intakeId_track: { courseId: d.courseId, intakeId: d.intakeId, track: d.track } } }),
  ]);
  if (!course || !intake || (d.studyCentreId && !centre)) back("/admin/classes", "error", "That course, intake or study centre no longer exists.");
  if (existing) back("/admin/classes", "error", "That class already exists for this intake and schedule.");
  if (d.mode === "BLENDED" && !centre) back("/admin/classes", "error", "A blended class needs a study centre for its in-person sessions.");

  const cls = await prisma.courseClass.create({ data: { courseId: d.courseId, intakeId: d.intakeId, track: d.track, mode: d.mode, studyCentreId: centre?.id, capacity: d.capacity } });
  const label = classLabel({ course, intake, track: d.track });
  await audit({ actor: user, action: "setup.class_created", summary: `${user.name} created the class ${label}`, entityType: "class", entityId: cls.id });
  await tellWaiting([course.id]);
  revalidatePath("/admin");
  back(`/admin/classes/${cls.id}`, "ok", "The class was created. Assign its lecturer next.");
}

const practiceSchema = z.object({ title: text(100, "Give the course a name."), intakeId: text(60, "Choose an intake."), lecturerId: optionalText(60) });

// A course for trying things out. It is not in Programs, intakes do not open classes of it, and its
// one class takes no applications: only its lecturer and administrators work in it.
export async function createPracticeCourseAction(form: FormData) {
  const user = await requireActor("setup.manage", "/admin/classes");
  const parsed = practiceSchema.safeParse({ title: value(form, "title"), intakeId: value(form, "intakeId"), lecturerId: value(form, "lecturerId") });
  if (!parsed.success) back("/admin/classes", "error", firstProblem(parsed.error));
  const { title, intakeId, lecturerId } = parsed.data;
  const [intake, lecturer, program, school, taken] = await Promise.all([
    prisma.intake.findUnique({ where: { id: intakeId } }),
    lecturerId ? prisma.user.findFirst({ where: { id: lecturerId, status: "ACTIVE", role: "LECTURER" } }) : null,
    prisma.program.findFirst({ orderBy: { sort: "asc" } }),
    prisma.school.findFirst({ orderBy: { sort: "asc" } }),
    prisma.course.findFirst({ where: { title: { equals: title, mode: "insensitive" } } }),
  ]);
  if (!intake || !program || !school) back("/admin/classes", "error", "That intake no longer exists.");
  if (lecturerId && !lecturer) back("/admin/classes", "error", "Choose an active lecturer.");
  if (taken) back("/admin/classes", "error", `There is already a course called ${taken.title}.`);
  const slug = title.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "course";
  const id = `practice--${slug}`;
  if (await prisma.course.findUnique({ where: { id } })) back("/admin/classes", "error", "There is already a practice course with a name like that.");

  const cls = await prisma.$transaction(async (tx) => {
    await tx.course.create({ data: { id, title, schoolId: school.id, programId: program.id, deliveryMode: "ONLINE", active: false, sort: 9999 } });
    return tx.courseClass.create({ data: { courseId: id, intakeId, track: "WEEKDAY", mode: "ONLINE", status: "CLOSED", staff: lecturer ? { create: { userId: lecturer.id, role: "LECTURER" } } : undefined } });
  });
  await audit({ actor: user, action: "setup.practice_course", summary: `${user.name} created the practice course ${title}${lecturer ? ` with ${lecturer.name} as its lecturer` : ""}`, entityType: "class", entityId: cls.id });
  revalidatePath("/admin");
  back(`/admin/classes/${cls.id}`, "ok", `${title} was created${lecturer ? `, and ${lecturer.name} is its lecturer` : ". Assign its lecturer next"}. It is not in the public list: add its students below, or make a registration link to send them.`);
}

// The list of classes as the person was seeing it: the same intake, search and page.
function classListPath(form: FormData): string {
  const was = new URLSearchParams(String(form.get("list") ?? "").slice(0, 300));
  const keep = new URLSearchParams(["intake", "q", "page", "all"].flatMap((k) => (was.get(k) ? [[k, was.get(k)!]] : [])));
  return keep.size ? `/admin/classes?${keep}` : "/admin/classes";
}

export async function setClassStatusAction(form: FormData) {
  const id = String(form.get("id") ?? "");
  const user = await requireActor("setup.manage", `/admin/classes/${id}`);
  const status = form.get("status") === "CLOSED" ? "CLOSED" : "OPEN";
  const cls = await prisma.courseClass.findUnique({ where: { id }, include: { course: true, intake: true } });
  if (!cls) back("/admin/classes", "error", "That class no longer exists.");
  await prisma.courseClass.update({ where: { id }, data: { status } });
  if (status === "OPEN") await tellWaiting([cls.courseId]);
  await audit({ actor: user, action: "setup.class_status", summary: `${user.name} ${status === "OPEN" ? "reopened" : "closed"} applications for ${classLabel(cls)}`, entityType: "class", entityId: id });
  const from = String(form.get("from") ?? "");
  back(from === "list" ? classListPath(form) : `/admin/classes/${id}`, "ok", status === "OPEN" ? "Students can apply to this class again." : "This class no longer takes applications.");
}

// Close or reopen many classes at once, for example every class of an intake that will not run.
export async function setClassesStatusAction(form: FormData) {
  const listPath = classListPath(form);
  const user = await requireActor("setup.manage", listPath);
  const status = form.get("status") === "CLOSED" ? "CLOSED" : "OPEN";
  const ids = [...new Set(form.getAll("ids").map(String).filter(Boolean))].slice(0, 1000);
  if (ids.length === 0) back(listPath, "error", "Tick at least one class first.");
  // Ended classes stay ended, and classes already in the chosen state are left alone.
  const classes = await prisma.courseClass.findMany({
    where: { id: { in: ids }, status: { notIn: ["ENDED", status] } },
    include: { course: true, intake: true },
  });
  if (classes.length === 0) {
    back(listPath, "ok", status === "OPEN" ? "The ticked classes already take applications." : "The ticked classes were already closed.");
  }
  await prisma.courseClass.updateMany({ where: { id: { in: classes.map((c) => c.id) } }, data: { status } });
  if (status === "OPEN") await tellWaiting([...new Set(classes.map((c) => c.courseId))]);
  const intakes = [...new Set(classes.map((c) => c.intake.name))];
  const n = classes.length;
  const what = `${n} ${n === 1 ? "class" : "classes"}${intakes.length === 1 ? ` of the ${intakes[0]} intake` : ""}`;
  await audit({
    actor: user, action: "setup.class_status",
    summary: `${user.name} ${status === "OPEN" ? "reopened" : "closed"} applications for ${what}`,
    meta: { classes: classes.map((c) => classLabel(c)) },
  });
  back(listPath, "ok", status === "OPEN" ? `Students can apply to ${what} again.` : `${what[0].toUpperCase()}${what.slice(1)} no longer take${n === 1 ? "s" : ""} applications.`);
}

const classSetupSchema = z.object({
  studyCentreId: optionalText(60),
  capacity: z.coerce.number().int("Places must be a whole number.").min(1, "Places must be at least 1.").max(1000, "That is too many places.").optional(),
});

// The study centre and number of places of a class, for example one an intake created by itself.
export async function updateClassSetupAction(form: FormData) {
  const id = String(form.get("id") ?? "");
  const user = await requireActor("setup.manage", `/admin/classes/${id}`);
  const cls = await prisma.courseClass.findUnique({ where: { id }, include: { course: true, intake: true, _count: { select: { enrolments: { where: { status: "ACTIVE" } } } } } });
  if (!cls) back("/admin/classes", "error", "That class no longer exists.");
  const parsed = classSetupSchema.safeParse({ studyCentreId: value(form, "studyCentreId"), capacity: value(form, "capacity") });
  if (!parsed.success) back(`/admin/classes/${id}`, "error", firstProblem(parsed.error));
  const { studyCentreId, capacity } = parsed.data;
  const centre = studyCentreId ? await prisma.studyCentre.findUnique({ where: { id: studyCentreId } }) : null;
  if (studyCentreId && !centre) back(`/admin/classes/${id}`, "error", "That study centre no longer exists.");
  if (cls.mode === "BLENDED" && !centre) back(`/admin/classes/${id}`, "error", "A blended class needs a study centre for its in-person sessions.");
  if (capacity && capacity < cls._count.enrolments) back(`/admin/classes/${id}`, "error", `${cls._count.enrolments} students are already enrolled. Places cannot be fewer.`);

  await prisma.courseClass.update({ where: { id }, data: { studyCentreId: centre?.id ?? null, capacity: capacity ?? null } });
  await audit({ actor: user, action: "setup.class_updated", summary: `${user.name} set ${classLabel(cls)} to ${centre ? centre.name : "no study centre"}, ${capacity ? `${capacity} places` : "no limit on places"}`, entityType: "class", entityId: id });
  back(`/admin/classes/${id}`, "ok", "The class was updated.");
}

export async function assignStaffAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const user = await requireActor("setup.manage", `/admin/classes/${classId}`);
  const [cls, person] = await Promise.all([
    prisma.courseClass.findUnique({ where: { id: classId }, include: { course: true, intake: true } }),
    prisma.user.findUnique({ where: { id: String(form.get("userId") ?? "") } }),
  ]);
  if (!cls) back("/admin/classes", "error", "That class no longer exists.");
  // Only people who already hold the role can be assigned, so assigning never grants access by itself.
  if (!person || person.status !== "ACTIVE" || (person.role !== "LECTURER" && person.role !== "FACILITATOR")) {
    back(`/admin/classes/${classId}`, "error", "Choose an active lecturer or study centre facilitator.");
  }
  await prisma.classStaff.upsert({
    where: { classId_userId: { classId, userId: person.id } },
    create: { classId, userId: person.id, role: person.role },
    update: { role: person.role },
  });
  await audit({ actor: user, action: "class.staff_assigned", summary: `${user.name} assigned ${person.name} (${ROLE_LABEL[person.role]}) to ${classLabel(cls)}`, entityType: "class", entityId: classId, meta: { userId: person.id } });
  back(`/admin/classes/${classId}`, "ok", `${person.name} was assigned to this class.`);
}

export async function removeStaffAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const userId = String(form.get("userId") ?? "");
  const user = await requireActor("setup.manage", `/admin/classes/${classId}`);
  const row = await prisma.classStaff.findUnique({ where: { classId_userId: { classId, userId } }, include: { user: true, class: { include: { course: true, intake: true } } } });
  if (!row) back(`/admin/classes/${classId}`, "error", "That person is not assigned to this class.");
  await prisma.classStaff.delete({ where: { classId_userId: { classId, userId } } });
  await audit({ actor: user, action: "class.staff_removed", summary: `${user.name} removed ${row.user.name} from ${classLabel(row.class)}`, entityType: "class", entityId: classId, meta: { userId } });
  back(`/admin/classes/${classId}`, "ok", `${row.user.name} was removed from this class.`);
}

// ---- Applying and changing an enrolment (students) ----

const applySchema = z.object({
  classId: text(60, "Choose a class."),
  county: text(60, "Enter the county you live in."),
  work: optionalText(100),
  note: optionalText(500),
});

export async function applyAction(form: FormData) {
  // From a class's registration link, the class is the one the link belongs to, whether or not it is
  // in the public list. A link that was turned off finds nothing.
  const code = value(form, "code");
  const page = code && /^[\w-]{6,40}$/.test(code) ? `/join/${code}` : "/apply";
  const user = await requireActor("classes.apply", page);
  const linked = code ? await prisma.courseClass.findUnique({ where: { joinCode: code }, select: { id: true } }) : null;
  if (code && !linked) back("/apply", "error", "That registration link no longer works. Ask the TIME office for a new one.");
  const parsed = applySchema.safeParse({ classId: linked?.id ?? value(form, "classId"), county: value(form, "county"), work: value(form, "work"), note: value(form, "note") });
  if (!parsed.success) back(page, "error", firstProblem(parsed.error));
  const { classId, county, work, note } = parsed.data;

  const cls = await prisma.courseClass.findUnique({ where: { id: classId }, include: { course: true, intake: true } });
  if (!cls || (linked ? cls.status === "ENDED" : cls.status !== "OPEN" || !cls.course.active || !takingApplications(cls.intake))) back("/apply", "error", "That class is not taking applications.");
  const [enrolled, pending] = await Promise.all([
    prisma.enrolment.findUnique({ where: { userId_classId: { userId: user.id, classId } } }),
    prisma.approvalRequest.findFirst({ where: { requestedById: user.id, type: "APPLICATION", status: "PENDING", payload: { path: ["classId"], equals: classId } } }),
  ]);
  if (enrolled?.status === "ACTIVE" || enrolled?.status === "COMPLETED") back("/apply", "error", "You are already enrolled in that class.");
  if (pending) back("/apply", "error", "You have already applied to that class. The registrar will review it.");

  const request = await prisma.approvalRequest.create({ data: { type: "APPLICATION", requestedById: user.id, payload: { classId, county, work: work ?? null }, note } });
  await audit({ actor: user, action: "approval.requested", summary: `${user.name} applied to ${classLabel(cls)}`, entityType: "approval", entityId: request.id, meta: { type: "APPLICATION", classId } });
  revalidatePath("/admin");
  await prisma.courseInterest.deleteMany({ where: { userId: user.id, courseId: cls.courseId } });
  back("/apply", "ok", "Your application has been sent. The registrar will review it and you will see the result here.");
}

const changeSchema = z.object({
  enrolmentId: text(60, "Choose a class."),
  change: z.enum(["WITHDRAW", "DEFER"], "Choose to withdraw or defer."),
  note: z.string().trim().min(10, "Give your reason (at least 10 characters).").max(500, "Keep your reason under 500 characters."),
});

export async function requestEnrolmentChangeAction(form: FormData) {
  const user = await requireUser();
  const parsed = changeSchema.safeParse({ enrolmentId: value(form, "enrolmentId"), change: value(form, "change"), note: form.get("note") });
  if (!parsed.success) back("/my-classes", "error", firstProblem(parsed.error));
  const { enrolmentId, change, note } = parsed.data;

  // The enrolment must be the person's own.
  const enrolment = await prisma.enrolment.findFirst({ where: { id: enrolmentId, userId: user.id }, include: { class: { include: { course: true, intake: true } } } });
  if (!enrolment || enrolment.status !== "ACTIVE") back("/my-classes", "error", "That enrolment is not active.");
  const pending = await prisma.approvalRequest.findFirst({ where: { requestedById: user.id, type: "ENROLMENT_CHANGE", status: "PENDING", payload: { path: ["enrolmentId"], equals: enrolmentId } } });
  if (pending) back("/my-classes", "error", "You already have a request waiting for this class.");

  const request = await prisma.approvalRequest.create({ data: { type: "ENROLMENT_CHANGE", requestedById: user.id, payload: { enrolmentId, change, classId: enrolment.classId }, note } });
  await audit({ actor: user, action: "approval.requested", summary: `${user.name} asked to ${change === "DEFER" ? "defer" : "withdraw from"} ${classLabel(enrolment.class)}`, entityType: "approval", entityId: request.id, meta: { type: "ENROLMENT_CHANGE", enrolmentId, change } });
  revalidatePath("/admin");
  back("/my-classes", "ok", "Your request has been sent to the registrar.");
}

// ---- Password reset by an administrator ----

const passwordSchema = z.object({
  userId: text(60, "Choose an account."),
  password: z.string().min(MIN_PASSWORD, `Choose a password of at least ${MIN_PASSWORD} characters.`).max(128, "That password is too long."),
});

export async function resetPasswordAction(form: FormData) {
  const userId = String(form.get("userId") ?? "");
  const returnTo = `/admin/users/${userId}/password`;
  const user = await requireActor("users.resetPassword", "/admin/users");
  const parsed = passwordSchema.safeParse({ userId, password: form.get("password") });
  if (!parsed.success) back(returnTo, "error", firstProblem(parsed.error));
  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) back("/admin/users", "error", "That account no longer exists.");
  if (target.id === user.id) back("/admin/users", "error", "Change your own password under Your account.");

  const ctx = await auth.$context;
  await ctx.internalAdapter.updatePassword(userId, await ctx.password.hash(parsed.data.password));
  // Sign the person out everywhere so only the new password works.
  await prisma.session.deleteMany({ where: { userId } });
  await audit({ actor: user, action: "user.password_reset", summary: `${user.name} set a new password for ${target.name}`, entityType: "user", entityId: userId });
  back("/admin/users", "ok", `${target.name} has a new password. Give it to them in person or by phone, and ask them to change it under Your account after signing in.`);
}

// ---- Waiting for a course that is not open yet (students) ----

export async function waitForCourseAction(form: FormData) {
  const courseId = String(form.get("courseId") ?? "");
  const returnTo = `/catalogue/${encodeURIComponent(courseId)}`;
  const user = await requireActor("classes.apply", returnTo);
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course || !course.active) back("/catalogue", "error", "That course is not offered.");
  if (form.get("stop") === "yes") {
    await prisma.courseInterest.deleteMany({ where: { userId: user.id, courseId } });
    back(returnTo, "ok", `You will no longer be told when ${course.title} opens.`);
  }
  await prisma.courseInterest.upsert({ where: { userId_courseId: { userId: user.id, courseId } }, create: { userId: user.id, courseId }, update: {} });
  back(returnTo, "ok", `Done. You will get a notification when ${course.title} opens for applications.`);
}

// ---- Adding students to a class, and its registration link ----

const ADD_AT_ONCE = 100;

// The office puts students straight into a class. They need an account first.
export async function addStudentsAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/admin/classes/${classId}`;
  const user = await requireActor("setup.manage", returnTo);
  const ids = [...new Set(form.getAll("ids").map(String).filter(Boolean))];
  if (!ids.length) back(returnTo, "error", "Tick at least one student first.");
  if (ids.length > ADD_AT_ONCE) back(returnTo, "error", `Add at most ${ADD_AT_ONCE} students at a time.`);
  const cls = await prisma.courseClass.findUnique({ where: { id: classId }, include: { course: true, intake: true } });
  if (!cls || cls.status === "ENDED") back(cls ? returnTo : "/admin/classes", "error", cls ? "This class has ended. Reopen it first." : "That class no longer exists.");

  const added: string[] = [], problems: string[] = [];
  for (const id of ids) {
    const student = await prisma.user.findFirst({ where: { id, role: "STUDENT", status: "ACTIVE" }, select: { id: true, name: true } });
    if (!student) { problems.push("One account is not an active student account."); continue; }
    try {
      await prisma.$transaction(async (tx) => {
        const now = await tx.enrolment.findUnique({ where: { userId_classId: { userId: id, classId } } });
        if (now?.status === "ACTIVE" || now?.status === "COMPLETED") throw new UserProblem(`${student.name} is already in this class.`);
        await enrolStudent(tx, id, classId);
        // An application the student had sent for this class is settled by this.
        await tx.approvalRequest.updateMany({ where: { requestedById: id, type: "APPLICATION", status: "PENDING", payload: { path: ["classId"], equals: classId } }, data: { status: "APPROVED", decidedById: user.id, decidedAt: new Date() } });
      });
    } catch (e) {
      if (!(e instanceof UserProblem)) throw e;
      problems.push(e.message);
      continue;
    }
    added.push(student.name);
    await audit({ actor: user, action: "enrolment.added", summary: `${user.name} added ${student.name} to ${classLabel(cls)}`, entityType: "user", entityId: id });
    await notify(id, { title: `You were added to ${cls.course.title}`, body: cls.course.tuitionUsd ? "Your class opens when Finance confirms your first payment. See Fees for how to pay." : "Open your class to see its lessons.", href: cls.course.tuitionUsd ? "/fees" : `/learn/${classId}` });
  }
  revalidatePath("/admin");
  const done = added.length === 1 ? `${added[0]} was added.` : `${added.length} students were added.`;
  if (!problems.length) back(returnTo, "ok", done);
  back(returnTo, added.length ? "ok" : "error", `${added.length ? `${done} ` : ""}${[...new Set(problems)].join(" ")}`);
}

// Undoes adding the wrong student. Once a student has paid or done any work, the record must stay,
// and they leave by asking to withdraw.
export async function removeStudentAction(form: FormData) {
  const enrolment = await prisma.enrolment.findUnique({ where: { id: String(form.get("enrolmentId") ?? "") }, include: { user: true, class: { include: { course: true, intake: true } } } });
  const returnTo = enrolment ? `/admin/classes/${enrolment.classId}` : "/admin/classes";
  const user = await requireActor("setup.manage", returnTo);
  if (!enrolment) back(returnTo, "error", "That student is no longer in the class.");
  const none = { none: {} };
  // The condition is part of the deletion, so nothing recorded in the same moment can be lost.
  const gone = await prisma.enrolment.deleteMany({ where: { id: enrolment.id, evaluatedAt: null, payments: none, refunds: none, progress: none, attendance: none, submissions: none, result: null, certificate: null, sponsorship: null } });
  if (!gone.count) back(returnTo, "error", `${enrolment.user.name} already has payments or work in this class, so the record must stay. They can ask to withdraw under My classes.`);
  await audit({ actor: user, action: "enrolment.removed", summary: `${user.name} removed ${enrolment.user.name} from ${classLabel(enrolment.class)}`, entityType: "user", entityId: enrolment.userId });
  revalidatePath("/admin");
  back(returnTo, "ok", `${enrolment.user.name} was removed from this class.`);
}

// Makes a class's registration link, replaces it with a new one, or turns it off.
export async function joinLinkAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/admin/classes/${classId}`;
  const user = await requireActor("setup.manage", returnTo);
  const off = form.get("how") === "off";
  const cls = await prisma.courseClass.findUnique({ where: { id: classId }, include: { course: true, intake: true } });
  if (!cls) back("/admin/classes", "error", "That class no longer exists.");
  if (!off && cls.status === "ENDED") back(returnTo, "error", "This class has ended. Reopen it first.");
  await prisma.courseClass.update({ where: { id: classId }, data: { joinCode: off ? null : randomBytes(9).toString("base64url") } });
  await audit({ actor: user, action: "setup.join_link", summary: `${user.name} ${off ? "turned off" : "made"} the registration link for ${classLabel(cls)}`, entityType: "class", entityId: classId });
  back(returnTo, "ok", off ? "The registration link no longer works." : cls.joinCode ? "A new link was made. The old one no longer works." : "The registration link is ready. Copy it and send it to your students.");
}
