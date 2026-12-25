"use server";

// What a system administrator may do with a person: put anyone in any class, pause or remove them,
// bring them back, and delete an account. Everything is recorded and the person is told.
import { revalidatePath } from "next/cache";
import { classLabel } from "@/lib/academics";
import { eraseProblem } from "@/lib/account-deletion";
import { back, UserProblem } from "@/lib/action-helpers";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { deleteUnusedEnrolment, enrolStudent } from "@/lib/enrol";
import { eraseSteps } from "@/lib/erase";
import { notify } from "@/lib/notify";
import { can, isRole, ROLE_LABEL } from "@/lib/permissions";
import { erasedEmail } from "@/lib/phone";
import { requireUser, type CurrentUser } from "@/lib/session";

const LIMIT = 100;

async function requireControl(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!can(user.role, "people.control")) back("/dashboard", "error", "Only a system administrator can do that.");
  return user;
}

// Back to the page the form was on: the class, or the person.
function pageOf(form: FormData, classId: string, userId: string) {
  return form.get("from") === "person" ? `/admin/users/${userId}` : `/admin/classes/${classId}`;
}

// Puts people in a class as its students, lecturers or facilitators.
export async function addPeopleAction(form: FormData) {
  const user = await requireControl();
  const classId = String(form.get("classId") ?? "");
  const ids = [...new Set(form.getAll("ids").map(String).filter(Boolean))].slice(0, LIMIT);
  const page = pageOf(form, classId, ids[0] ?? "");
  const as = String(form.get("as") ?? "STUDENT");
  if (as !== "STUDENT" && as !== "LECTURER" && as !== "FACILITATOR") back(page, "error", "Choose how to add them.");
  if (!ids.length) back(page, "error", "Tick at least one person first.");
  const cls = await prisma.courseClass.findUnique({ where: { id: classId }, include: { course: true, intake: true } });
  if (!cls) back(ids.length === 1 && form.get("from") === "person" ? page : "/admin/classes", "error", "Choose a class.");
  if (cls.status === "ENDED") back(page, "error", "This class has ended. Reopen it first.");

  const added: string[] = [], problems: string[] = [];
  for (const id of ids) {
    const person = await prisma.user.findFirst({ where: { id, status: "ACTIVE" }, select: { id: true, name: true, role: true } });
    if (!person) { problems.push("One account is suspended or no longer exists."); continue; }
    try {
      await prisma.$transaction(async (tx) => {
        if (as === "STUDENT") {
          const now = await tx.enrolment.findUnique({ where: { userId_classId: { userId: id, classId } } });
          if (now?.status === "ACTIVE" || now?.status === "COMPLETED") throw new UserProblem(`${person.name} is already a student in this class.`);
          if (await tx.classStaff.findUnique({ where: { classId_userId: { classId, userId: id } } })) throw new UserProblem(`${person.name} teaches this class, so they cannot also be its student.`);
          await enrolStudent(tx, id, classId);
          await tx.approvalRequest.updateMany({ where: { requestedById: id, type: "APPLICATION", status: "PENDING", payload: { path: ["classId"], equals: classId } }, data: { status: "APPROVED", decidedById: user.id, decidedAt: new Date() } });
          return;
        }
        const enrolled = await tx.enrolment.findUnique({ where: { userId_classId: { userId: id, classId } } });
        if (enrolled?.status === "ACTIVE") throw new UserProblem(`${person.name} is a student in this class. Remove them as a student first.`);
        if (person.role !== as) {
          // Teaching a class needs the matching role. A student is given it; an office role is never taken away by this.
          if (person.role !== "STUDENT") throw new UserProblem(`${person.name} is ${ROLE_LABEL[person.role]}. Change their role to ${ROLE_LABEL[as]} first.`);
          await tx.user.update({ where: { id }, data: { role: as } });
        }
        await tx.classStaff.upsert({ where: { classId_userId: { classId, userId: id } }, create: { classId, userId: id, role: as }, update: { role: as } });
      });
    } catch (e) {
      if (!(e instanceof UserProblem)) throw e;
      problems.push(e.message);
      continue;
    }
    added.push(person.name);
    if (as === "STUDENT") {
      await audit({ actor: user, action: "enrolment.added", summary: `${user.name} added ${person.name} to ${classLabel(cls)}`, entityType: "user", entityId: id });
      const fee = Boolean(cls.course.tuitionUsd);
      await notify(id, { title: `You were added to ${cls.course.title}`, body: fee ? "Your class opens when Finance confirms your first payment. See Fees for how to pay." : "Open your class to see its lessons.", href: fee ? "/fees" : `/learn/${classId}` });
    } else {
      if (person.role !== as) await audit({ actor: user, action: "user.role_changed", summary: `${user.name} changed ${person.name} from ${ROLE_LABEL[person.role]} to ${ROLE_LABEL[as]}`, entityType: "user", entityId: id, meta: { from: person.role, to: as } });
      await audit({ actor: user, action: "class.staff_assigned", summary: `${user.name} assigned ${person.name} (${ROLE_LABEL[as]}) to ${classLabel(cls)}`, entityType: "class", entityId: classId, meta: { userId: id } });
      await notify(id, { title: `You were assigned to ${cls.course.title}`, body: `You are its ${ROLE_LABEL[as].toLowerCase()}. Open the class to begin.`, href: `/teach/${classId}` });
    }
  }
  revalidatePath("/admin");
  const done = added.length === 1 ? `${added[0]} was added to ${cls.course.title}.` : `${added.length} people were added.`;
  if (!problems.length) back(page, "ok", done);
  back(page, added.length ? "ok" : "error", `${added.length ? `${done} ` : ""}${[...new Set(problems)].join(" ")}`);
}

// Pauses, removes or brings back a student of a class, whatever is on their record. Payments, marks
// and attendance are kept, so nothing is lost if they come back.
export async function setEnrolmentAction(form: FormData) {
  const user = await requireControl();
  const enrolment = await prisma.enrolment.findUnique({ where: { id: String(form.get("enrolmentId") ?? "") }, include: { user: true, class: { include: { course: true, intake: true } } } });
  if (!enrolment) back("/admin/classes", "error", "That student is no longer in the class.");
  const page = pageOf(form, enrolment.classId, enrolment.userId);
  const how = form.get("how");
  const CHANGE = {
    pause: { from: ["ACTIVE"], to: "DEFERRED", did: "paused", title: "Your place is paused", body: "You cannot open the class for now. Your work and payments are kept." },
    remove: { from: ["ACTIVE", "DEFERRED"], to: "WITHDRAWN", did: "removed", title: "You were removed from a class", body: "If you think this is a mistake, ask the TIME office under Help." },
    back: { from: ["DEFERRED", "WITHDRAWN"], to: "ACTIVE", did: "brought back", title: "Your place is active again", body: "You can open your class again." },
  } as const;
  if (how !== "pause" && how !== "remove" && how !== "back") back(page, "error", "Choose what to do.");
  const change = CHANGE[how];
  const { name } = enrolment.user;
  const changed = await prisma.$transaction(async (tx) => {
    // Someone with nothing on their record leaves no trace, and no fee to pay.
    const count = how === "remove" && (await deleteUnusedEnrolment(tx, enrolment.id)) ? 1
      : (await tx.enrolment.updateMany({ where: { id: enrolment.id, status: { in: [...change.from] } }, data: { status: change.to } })).count;
    // A request of theirs to withdraw or defer is settled by this.
    if (count) await tx.approvalRequest.updateMany({ where: { requestedById: enrolment.userId, type: "ENROLMENT_CHANGE", status: "PENDING", payload: { path: ["enrolmentId"], equals: enrolment.id } }, data: { status: "CANCELLED", decisionNote: `An administrator ${change.did} this student.` } });
    return count;
  });
  if (!changed) back(page, "error", `${name}'s place has already changed, or the course is completed.`);
  await audit({ actor: user, action: `enrolment.${how === "back" ? "restored" : change.did}`, summary: `${user.name} ${change.did} ${name} ${how === "back" ? "to" : how === "pause" ? "in" : "from"} ${classLabel(enrolment.class)}`, entityType: "user", entityId: enrolment.userId });
  await notify(enrolment.userId, { title: `${change.title}: ${enrolment.class.course.title}`, body: change.body, href: "/my-classes" });
  revalidatePath("/admin");
  back(page, "ok", how === "pause" ? `${name} is paused in ${enrolment.class.course.title} and cannot open it until you bring them back.` : how === "remove" ? `${name} was removed from ${enrolment.class.course.title}.` : `${name} is back in ${enrolment.class.course.title}.`);
}

// Deletes an account without the person having asked. Personal details and sign-in go; academic and
// fee records stay under the name "Deleted account", as when a person asks for it themselves.
export async function deleteAccountAction(form: FormData) {
  const user = await requireControl();
  const id = String(form.get("userId") ?? "");
  const page = `/admin/users/${id}`;
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target || !isRole(target.role)) back("/admin/users", "error", "That account no longer exists.");
  if (form.get("confirm") !== "yes") back(page, "error", "Tick the box to confirm that the account should be deleted.");
  const reason = String(form.get("reason") ?? "").trim().slice(0, 300);
  if (reason.length < 5) back(page, "error", "Say briefly why the account is being deleted. It is kept in the activity log.");
  const problem = eraseProblem({
    actorId: user.id, actorRole: user.role, targetId: id, targetRole: target.role,
    activeAdminCount: await prisma.user.count({ where: { role: "ADMIN", status: "ACTIVE" } }), alreadyErased: target.email === erasedEmail(id),
  });
  if (problem) back(page, "error", problem);
  await prisma.$transaction(eraseSteps(id));
  // The name is left out: the person's details are gone from here on.
  await audit({ actor: user, action: "account.erased", summary: `${user.name} deleted an account (${target.studentNumber ?? ROLE_LABEL[target.role]}). Reason: ${reason}`, entityType: "user", entityId: id });
  revalidatePath("/", "layout");
  back("/admin/users", "ok", `${target.name}'s account has been deleted.`);
}
