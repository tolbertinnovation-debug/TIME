"use server";

import { z } from "zod";
import { assignStaffAction, createCentreAction, createClassAction, createIntakeAction, createPracticeCourseAction, setClassStatusAction } from "@/app/academic-actions";
import { changeRoleAction } from "@/app/actions";
import { createAssessmentAction } from "@/app/assessment-actions";
import { sendCommunityAction } from "@/app/community-chat-actions";
import { sendMessageAction } from "@/app/message-actions";
import { addLessonFilesAction, createModuleAction, createSessionAction, postAnnouncementAction, saveLessonAction } from "@/app/teaching-actions";
import { isTaskKind, TASKS, type TaskKind } from "@/lib/assistant-tasks";
import { prepareForm, type Prepared } from "@/lib/assistant-task-forms";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

export type TaskResult = { ok: string; href?: string } | { error: string };

const values = z.record(z.string().max(30), z.string().max(21_000)).refine((v) => Object.keys(v).length <= 12);
const ENDED = "Your session has ended. Please sign in again.";
const REFUSED = "Your role does not allow that.";

// The form for one task, filled in with what the assistant understood. Changes nothing.
export async function prepareTask(kind: unknown, args: unknown): Promise<Prepared> {
  const user = await getCurrentUser();
  if (!user) return { problem: ENDED };
  const input = values.safeParse(args);
  if (!isTaskKind(kind) || !input.success) return { problem: "That task could not be prepared." };
  if (!TASKS[kind].allowed(user.role)) return { problem: REFUSED };
  return prepareForm(user, { kind, args: input.data });
}

// The platform's own actions finish by sending the person to a page with a message; here that
// message is shown in the chat instead.
async function outcome(action: (form: FormData) => Promise<unknown>, form: FormData): Promise<TaskResult> {
  try {
    await action(form);
    return { ok: "Done." };
  } catch (error) {
    const digest = (error as { digest?: unknown } | null)?.digest;
    if (typeof digest !== "string" || !digest.startsWith("NEXT_REDIRECT;")) throw error;
    const to = new URL(digest.split(";").slice(2, -2).join(";"), "https://platform.invalid");
    if (to.pathname === "/sign-in") return { error: ENDED };
    const problem = to.searchParams.get("error");
    if (problem) return { error: problem };
    if (to.searchParams.get("notice") === "not-allowed") return { error: REFUSED };
    return { ok: to.searchParams.get("ok") ?? "Done.", href: to.pathname };
  }
}

async function run(kind: TaskKind, form: FormData): Promise<TaskResult> {
  const get = (key: string) => String(form.get(key) ?? "").trim();
  switch (kind) {
    case "give_teaching_role": {
      // The assistant only moves people between student and teaching roles; the office is changed under Accounts.
      const target = await prisma.user.findUnique({ where: { id: get("userId") }, select: { role: true } });
      if (!target || !["STUDENT", "LECTURER", "FACILITATOR"].includes(target.role) || !["LECTURER", "FACILITATOR"].includes(get("role"))) return { error: "Choose a person and a teaching role." };
      return outcome(changeRoleAction, form);
    }
    case "create_practice_course": return outcome(createPracticeCourseAction, form);
    case "create_class": return outcome(createClassAction, form);
    case "assign_staff": return outcome(assignStaffAction, form);
    case "set_applications":
      if (!["OPEN", "CLOSED"].includes(get("status"))) return { error: "Choose open or closed." };
      form.set("id", get("classId"));
      return outcome(setClassStatusAction, form);
    case "create_intake": return outcome(createIntakeAction, form);
    case "create_centre": return outcome(createCentreAction, form);
    case "announce_class": return outcome(postAnnouncementAction, form);
    case "add_session": return outcome(createSessionAction, form);
    case "create_assessment": return outcome(createAssessmentAction, form);
    case "write_lesson": {
      if (get("title").length < 1 || get("body").length < 20) return { error: "Give the lesson a title and write at least 20 characters." };
      const cls = await prisma.courseClass.findUnique({ where: { id: get("classId") }, select: { courseId: true } });
      if (!cls) return { error: "Choose a class." };
      const find = () => prisma.module.findFirst({ where: { courseId: cls.courseId, title: { equals: get("module"), mode: "insensitive" } }, select: { id: true } });
      let mod = await find();
      if (!mod) {
        const fresh = new FormData();
        fresh.set("classId", get("classId"));
        fresh.set("title", get("module"));
        const made = await outcome(createModuleAction, fresh);
        if ("error" in made) return made;
        mod = await find();
      }
      form.set("moduleId", mod?.id ?? "");
      return outcome(saveLessonAction, form);
    }
    case "add_to_lesson": {
      const [classId, lessonId] = get("lesson").split(":");
      form.set("classId", classId);
      form.set("lessonId", lessonId ?? "");
      return outcome(addLessonFilesAction, form);
    }
    case "send_message": {
      const [type, ...rest] = get("to").split(":");
      form.delete("to");
      if (!["to", "group"].includes(type) || !rest.length) return { error: "Choose who to send it to." };
      form.set(type, rest.join(":"));
      form.set("mode", "separate");
      const sent = await outcome(sendMessageAction, form);
      return "ok" in sent && sent.ok === "Done." ? { ...sent, ok: "Your message was sent." } : sent;
    }
    case "announce_community": {
      const sent = await sendCommunityAction(get("body"), null, true);
      return "error" in sent ? sent : { ok: "Your announcement was posted, and everyone was notified.", href: "/community" };
    }
  }
}

// Does the task, after the person pressed its button. Each action checks the person's role and the
// details again, and writes to the activity log, exactly as it does from its own page.
export async function runTask(kind: unknown, input: unknown): Promise<TaskResult> {
  const user = await getCurrentUser();
  if (!user) return { error: ENDED };
  const parsed = values.safeParse(input);
  if (!isTaskKind(kind) || !parsed.success) return { error: "That task could not be done." };
  if (!TASKS[kind].allowed(user.role)) return { error: REFUSED };
  const form = new FormData();
  for (const [key, value] of Object.entries(parsed.data)) form.set(key, value);
  return run(kind, form);
}
