"use server";

import { revalidatePath } from "next/cache";
import { back } from "@/lib/action-helpers";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { notify } from "@/lib/notify";
import { BIO_MAX, canBeBlocked, cleanBio, COUNTY_MAX, photoProblem, REPORT_MAX } from "@/lib/people-rules";
import { CAPABILITIES } from "@/lib/permissions";
import { getCurrentUser, requireCapability, requireUser } from "@/lib/session";

const SETTINGS = "/account/settings";
export type PhotoResult = { ok: true } | { error: string };

// The photo arrives already made small and square on the person's phone (see PhotoPicker).
export async function savePhotoAction(form: FormData): Promise<PhotoResult> {
  const user = await getCurrentUser();
  if (!user) return { error: "Sign in again to change your photo." };
  const file = form.get("photo");
  if (!(file instanceof Blob)) return { error: "Choose a photo first." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const problem = photoProblem(bytes);
  if (problem === "empty") return { error: "Choose a photo first." };
  if (problem === "too-big") return { error: "That photo is too large. Please try another one." };
  if (problem) return { error: "That file is not a photo we can use. Please choose a JPG or PNG picture." };
  const now = new Date();
  await prisma.$transaction([
    prisma.userPhoto.upsert({ where: { userId: user.id }, create: { userId: user.id, data: bytes }, update: { data: bytes } }),
    prisma.user.update({ where: { id: user.id }, data: { photoAt: now } }),
  ]);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function removePhotoAction() {
  const user = await requireUser();
  await prisma.$transaction([
    prisma.userPhoto.deleteMany({ where: { userId: user.id } }),
    prisma.user.update({ where: { id: user.id }, data: { photoAt: null } }),
  ]);
  revalidatePath("/", "layout");
  back(SETTINGS, "ok", "Your photo has been removed.");
}

export async function saveProfileAction(form: FormData) {
  const user = await requireUser();
  const raw = String(form.get("bio") ?? "");
  if (raw.trim().length > BIO_MAX) back(SETTINGS, "error", `Keep "About me" under ${BIO_MAX} characters.`);
  const bio = cleanBio(raw);
  const county = String(form.get("county") ?? "").trim().slice(0, COUNTY_MAX);
  await prisma.user.update({ where: { id: user.id }, data: { bio: bio || null, county: county || null } });
  revalidatePath("/", "layout");
  back(SETTINGS, "ok", "Your profile has been saved.");
}

// Whether others see the green dot and "Active 5 min ago".
export async function saveActiveStatusAction(form: FormData) {
  const user = await requireUser();
  const show = form.get("show") === "yes";
  await prisma.user.update({ where: { id: user.id }, data: { showActive: show } });
  revalidatePath("/", "layout");
  back(SETTINGS, "ok", show ? "People can see when you are active." : "Your active status is hidden.");
}

// Whether the TIME app shows new messages while it is closed.
export async function saveMessageAlertsAction(form: FormData) {
  const user = await requireUser();
  const on = form.get("messages") === "yes";
  await prisma.user.update({ where: { id: user.id }, data: { pushMessages: on } });
  back(SETTINGS, "ok", on ? "Your phone will tell you about new messages." : "Your phone will not tell you about new messages. Calls still ring.");
}

// Blocking is between students. The blocked student is not told; they simply cannot write any more.
export async function blockAction(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("userId") ?? "");
  const target = await prisma.user.findUnique({ where: { id }, select: { id: true, role: true } });
  if (!target || target.id === user.id) back("/people", "error", "That person could not be found.");
  if (user.role !== "STUDENT" || !canBeBlocked(target.role)) back(`/people/${id}`, "error", "Only students can block other students. To report a problem with a staff member, use Report.");
  await prisma.userBlock.upsert({ where: { blockerId_blockedId: { blockerId: user.id, blockedId: id } }, create: { blockerId: user.id, blockedId: id }, update: {} });
  revalidatePath("/", "layout");
  back(`/people/${id}`, "ok", "Blocked. They can no longer write to you, and you will not see their messages in the chats.");
}

export async function unblockAction(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("userId") ?? "");
  await prisma.userBlock.deleteMany({ where: { blockerId: user.id, blockedId: id } });
  revalidatePath("/", "layout");
  back(`/people/${id}`, "ok", "Unblocked.");
}

// Finds the chat message being reported, if the reporter could see it, so the office sees what was said.
async function quoted(messageId: string, authorId: string, reporterId: string): Promise<string | null> {
  if (!messageId) return null;
  const community = await prisma.communityMessage.findFirst({ where: { id: messageId, authorId }, select: { body: true } });
  if (community) return community.body;
  const inClass = await prisma.classChatMessage.findFirst({
    where: {
      id: messageId,
      authorId,
      class: { OR: [{ enrolments: { some: { userId: reporterId } } }, { staff: { some: { userId: reporterId } } }] },
    },
    select: { body: true },
  });
  return inClass?.body ?? null;
}

export async function reportAction(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("userId") ?? "");
  const reason = String(form.get("reason") ?? "").trim();
  const target = await prisma.user.findUnique({ where: { id }, select: { id: true, name: true } });
  if (!target || target.id === user.id) back("/people", "error", "That person could not be found.");
  if (reason.length < 5) back(`/people/${id}`, "error", "Tell us briefly what happened.", { report: String(form.get("messageId") ?? "") });
  if (reason.length > REPORT_MAX) back(`/people/${id}`, "error", `Keep it under ${REPORT_MAX} characters.`);
  const recent = await prisma.personReport.count({ where: { reporterId: user.id, createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } } });
  if (recent >= 10) back(`/people/${id}`, "error", "You have sent several reports in the last hour. The office will look at them soon.");
  const quote = await quoted(String(form.get("messageId") ?? ""), id, user.id);
  const report = await prisma.personReport.create({ data: { reporterId: user.id, reportedId: id, reason, quote } });
  const office = await prisma.user.findMany({ where: { status: "ACTIVE", role: { in: [...CAPABILITIES["people.moderate"]] } }, select: { id: true } });
  await notify(office.map((o) => o.id), { title: `A person was reported: ${target.name}`, body: reason, href: "/admin/conduct" });
  await audit({ actor: user, action: "people.reported", summary: `${user.name} reported ${target.name}`, entityType: "person_report", entityId: report.id });
  back(`/people/${id}`, "ok", "Thank you. The TIME office will look into it. You can also block a student so they cannot write to you.");
}

export async function handleReportAction(form: FormData) {
  const user = await requireCapability("people.moderate");
  const id = String(form.get("reportId") ?? "");
  const report = await prisma.personReport.findFirst({ where: { id, handledAt: null }, include: { reported: { select: { name: true } } } });
  if (!report) back("/admin/conduct", "error", "That report was already dealt with.");
  await prisma.personReport.update({ where: { id }, data: { handledAt: new Date(), handledById: user.id } });
  await audit({ actor: user, action: "people.report_handled", summary: `${user.name} marked a report about ${report.reported.name} as dealt with`, entityType: "person_report", entityId: id });
  back("/admin/conduct", "ok", "Marked as dealt with.");
}
