// People on the platform: profiles, the directory, and blocking between students.
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { isStaff } from "@/lib/message-rules";
import { photoUrl } from "@/lib/people-rules";
import { ROLE_LABEL, type Role } from "@/lib/permissions";
import type { CurrentUser } from "@/lib/session";

// Students the person blocked, and students who blocked them: neither can write to the other.
export async function blockedEitherWay(userId: string): Promise<Set<string>> {
  const rows = await prisma.userBlock.findMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] } });
  return new Set(rows.map((r) => (r.blockerId === userId ? r.blockedId : r.blockerId)));
}

// The people this person has blocked, whose messages they no longer see in the chats.
export async function blockedBy(userId: string): Promise<Set<string>> {
  return new Set((await prisma.userBlock.findMany({ where: { blockerId: userId }, select: { blockedId: true } })).map((r) => r.blockedId));
}

export async function isBlockedBetween(a: string, b: string): Promise<boolean> {
  return (await prisma.userBlock.count({ where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] } })) > 0;
}

// Where a person studies or teaches: the TIME schools and courses, newest first.
async function studiesOf(userIds: string[]) {
  const [enrolments, teaching] = await Promise.all([
    prisma.enrolment.findMany({
      where: { userId: { in: userIds }, status: { in: ["ACTIVE", "COMPLETED"] } },
      orderBy: { enrolledAt: "desc" },
      select: { userId: true, classId: true, class: { select: { course: { select: { title: true, school: { select: { id: true, short: true, title: true } } } } } } },
    }),
    prisma.classStaff.findMany({
      where: { userId: { in: userIds } },
      select: { userId: true, classId: true, class: { select: { course: { select: { title: true, school: { select: { id: true, short: true, title: true } } } } } } },
    }),
  ]);
  const out = new Map<string, { classIds: Set<string>; courses: string[]; schools: Map<string, string> }>();
  type Entry = { classIds: Set<string>; courses: string[]; schools: Map<string, string> };
  for (const r of [...enrolments, ...teaching]) {
    const entry: Entry = out.get(r.userId) ?? { classIds: new Set<string>(), courses: [], schools: new Map<string, string>() };
    entry.classIds.add(r.classId);
    if (!entry.courses.includes(r.class.course.title)) entry.courses.push(r.class.course.title);
    entry.schools.set(r.class.course.school.id, r.class.course.school.title);
    out.set(r.userId, entry);
  }
  return out;
}

export type PersonCard = {
  id: string;
  name: string;
  role: Role;
  roleLabel: string;
  photo: string | null;
  county: string | null;
  schools: string[];
  courses: string[];
  classmate: boolean;
};

export const SCOPES = ["all", "classmates", "students", "staff"] as const;
export type Scope = (typeof SCOPES)[number];

// The directory: everyone with an active account, found by name, county, school or course.
export async function directory(viewer: CurrentUser, opts: { q?: string; scope?: Scope; school?: string }): Promise<PersonCard[]> {
  const q = opts.q?.trim().slice(0, 60) ?? "";
  const mine = await studiesOf([viewer.id]);
  const myClasses = [...(mine.get(viewer.id)?.classIds ?? [])];
  const where: Prisma.UserWhereInput = { status: "ACTIVE", id: { not: viewer.id } };
  const and: Prisma.UserWhereInput[] = [];
  if (q) {
    and.push({ OR: [
      { name: { contains: q, mode: "insensitive" } },
      { county: { contains: q, mode: "insensitive" } },
      { enrolments: { some: { status: { in: ["ACTIVE", "COMPLETED"] }, class: { course: { title: { contains: q, mode: "insensitive" } } } } } },
    ] });
  }
  if (opts.scope === "classmates") {
    and.push({ OR: [
      { enrolments: { some: { classId: { in: myClasses }, status: { in: ["ACTIVE", "COMPLETED"] } } } },
      { classStaff: { some: { classId: { in: myClasses } } } },
    ] });
  } else if (opts.scope === "students") and.push({ role: "STUDENT" });
  else if (opts.scope === "staff") and.push({ role: { not: "STUDENT" } });
  if (opts.school) {
    and.push({ OR: [
      { enrolments: { some: { status: { in: ["ACTIVE", "COMPLETED"] }, class: { course: { schoolId: opts.school } } } } },
      { classStaff: { some: { class: { course: { schoolId: opts.school } } } } },
    ] });
  }
  if (and.length) where.AND = and;
  const people = await prisma.user.findMany({ where, orderBy: { name: "asc" }, take: 120, select: { id: true, name: true, role: true, county: true, photoAt: true } });
  const studies = await studiesOf(people.map((p) => p.id));
  const mineSet = new Set(myClasses);
  return people.map((p) => {
    const s = studies.get(p.id);
    return {
      id: p.id,
      name: p.name,
      role: p.role as Role,
      roleLabel: ROLE_LABEL[p.role as Role],
      photo: photoUrl(p.id, p.photoAt),
      county: p.county,
      schools: [...(s?.schools.values() ?? [])],
      courses: s?.courses ?? [],
      classmate: [...(s?.classIds ?? [])].some((id) => mineSet.has(id)),
    };
  });
}

export type Profile = PersonCard & { bio: string | null; since: Date; sharedCourses: string[]; blockedByMe: boolean; blockedMe: boolean };

// One person's profile, as the viewer sees it.
export async function profile(viewer: CurrentUser, id: string): Promise<Profile | null> {
  const p = await prisma.user.findFirst({ where: { id, status: "ACTIVE" }, select: { id: true, name: true, role: true, county: true, bio: true, photoAt: true, createdAt: true } });
  if (!p) return null;
  const [studies, blocks] = await Promise.all([
    studiesOf([viewer.id, p.id]),
    prisma.userBlock.findMany({ where: { OR: [{ blockerId: viewer.id, blockedId: p.id }, { blockerId: p.id, blockedId: viewer.id }] } }),
  ]);
  const theirs = studies.get(p.id), mine = studies.get(viewer.id);
  const shared = new Set([...(theirs?.classIds ?? [])].filter((c) => mine?.classIds.has(c)));
  const sharedCourses = shared.size
    ? (await prisma.courseClass.findMany({ where: { id: { in: [...shared] } }, select: { course: { select: { title: true } } } })).map((c) => c.course.title)
    : [];
  return {
    id: p.id,
    name: p.name,
    role: p.role as Role,
    roleLabel: ROLE_LABEL[p.role as Role],
    photo: photoUrl(p.id, p.photoAt),
    county: p.county,
    schools: [...(theirs?.schools.values() ?? [])],
    courses: theirs?.courses ?? [],
    classmate: shared.size > 0,
    bio: p.bio,
    since: p.createdAt,
    sharedCourses: [...new Set(sharedCourses)],
    blockedByMe: blocks.some((b) => b.blockerId === viewer.id),
    blockedMe: blocks.some((b) => b.blockerId === p.id),
  };
}

// A short line under a person's name: "Student · School of Business" or "Lecturer".
export function personLine(p: Pick<PersonCard, "role" | "roleLabel" | "schools">): string {
  return isStaff(p.role) || !p.schools.length ? p.roleLabel : `${p.roleLabel} · ${p.schools.slice(0, 2).join(", ")}`;
}
