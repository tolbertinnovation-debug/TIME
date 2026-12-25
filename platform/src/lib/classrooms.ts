// Every classroom at a glance, for the system administrator: what each class holds, and what
// happened last in any of them. Private messages between people are never part of it.
import { TRACK_LABEL } from "@/lib/academics";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";

export const CLASSROOMS_PAGE = 10;
export const LATEST = 25;

// A class counts as in use once it has people or anything of its own in it.
const IN_USE: Prisma.CourseClassWhereInput = {
  OR: [
    { enrolments: { some: { status: { in: ["ACTIVE", "COMPLETED"] } } } }, { staff: { some: {} } }, { chat: { some: {} } },
    { sessions: { some: {} } }, { assessments: { some: {} } }, { announcements: { some: {} } }, { posts: { some: {} } },
  ],
};

export async function classrooms({ q, everyClass, page }: { q: string; everyClass: boolean; page: number }) {
  const has = { contains: q, mode: "insensitive" as const };
  const where: Prisma.CourseClassWhereInput = {
    AND: [
      everyClass ? {} : IN_USE,
      q ? { OR: [{ course: { title: has } }, { intake: { name: has } }, { staff: { some: { user: { name: has } } } }] } : {},
    ],
  };
  const total = await prisma.courseClass.count({ where });
  const pages = Math.max(1, Math.ceil(total / CLASSROOMS_PAGE));
  const at = Math.min(pages, Math.max(1, Math.floor(page) || 1));
  const classes = await prisma.courseClass.findMany({
    where, skip: (at - 1) * CLASSROOMS_PAGE, take: CLASSROOMS_PAGE,
    // Classes that have ended come last.
    orderBy: [{ endedAt: { sort: "desc", nulls: "first" } }, { intake: { startDate: "asc" } }, { course: { sort: "asc" } }, { track: "asc" }, { id: "asc" }],
    include: {
      course: { include: { _count: { select: { modules: true } } } }, intake: true, studyCentre: true,
      staff: { where: { role: "LECTURER" }, include: { user: { select: { name: true } } } },
      _count: { select: { enrolments: { where: { status: "ACTIVE" } }, sessions: true, assessments: true, chat: { where: { hiddenAt: null } } } },
    },
  });
  // Lessons belong to the course, so classes of the same course share them.
  const courseIds = [...new Set(classes.map((c) => c.courseId))];
  const lessons = await prisma.lesson.findMany({ where: { module: { courseId: { in: courseIds } } }, select: { status: true, module: { select: { courseId: true } }, _count: { select: { files: { where: { ready: true } } } } } });
  return {
    total, pages, page: at,
    classes: classes.map((c) => {
      const mine = lessons.filter((l) => l.module.courseId === c.courseId);
      const published = mine.filter((l) => l.status === "PUBLISHED").length;
      return {
        id: c.id, courseId: c.courseId, title: c.course.title, label: `${c.intake.name} · ${TRACK_LABEL[c.track]}`, status: c.status, centre: c.studyCentre?.name,
        lecturers: c.staff.map((s) => s.user.name), students: c._count.enrolments, sessions: c._count.sessions, assessments: c._count.assessments,
        messages: c._count.chat, lessons: published, drafts: mine.length - published, files: mine.reduce((n, l) => n + l._count.files, 0),
      };
    }),
  };
}

export type Happening = { key: string; at: Date; kind: string; who: string; text: string; place: string; href: string };

// The newest things said, posted, published, planned and handed in, across every classroom.
export async function latestInClassrooms(): Promise<Happening[]> {
  const cls = { select: { id: true, course: { select: { title: true } } } };
  const by = { select: { name: true } };
  const newest = { orderBy: { createdAt: "desc" as const }, take: LATEST };
  const [chat, posts, announcements, lessons, files, assessments, submissions] = await Promise.all([
    prisma.classChatMessage.findMany({ where: { hiddenAt: null }, ...newest, include: { class: cls, author: by } }),
    prisma.post.findMany({ where: { hiddenAt: null }, ...newest, include: { class: cls, author: by } }),
    prisma.announcement.findMany({ ...newest, include: { class: cls, author: by } }),
    prisma.lesson.findMany({ where: { status: "PUBLISHED", publishedAt: { not: null } }, orderBy: { publishedAt: "desc" }, take: LATEST, include: { module: { include: { course: { select: { id: true, title: true } } } } } }),
    prisma.lessonFile.findMany({ where: { ready: true, lessonId: { not: null } }, ...newest, select: { id: true, name: true, createdAt: true, uploader: by, lesson: { select: { id: true, title: true, module: { select: { course: { select: { id: true, title: true } } } } } } } }),
    prisma.assessment.findMany({ ...newest, include: { class: cls } }),
    prisma.submission.findMany({ where: { submittedAt: { not: null } }, orderBy: { submittedAt: "desc" }, take: LATEST, select: { id: true, submittedAt: true, enrolment: { select: { user: by } }, assessment: { select: { id: true, title: true, class: cls } } } }),
  ]);
  const name = (p: { name: string } | null) => p?.name ?? "A removed account";
  const rows: Happening[] = [
    ...chat.map((m) => ({ key: `c${m.id}`, at: m.createdAt, kind: "Class chat", who: name(m.author), text: m.body, place: m.class.course.title, href: `/classroom/${m.class.id}` })),
    ...posts.map((p) => ({ key: `p${p.id}`, at: p.createdAt, kind: "Discussion", who: name(p.author), text: p.body, place: p.class.course.title, href: `/discussion/${p.class.id}#post-${p.parentId ?? p.id}` })),
    ...announcements.map((a) => ({ key: `a${a.id}`, at: a.createdAt, kind: "Announcement", who: name(a.author), text: a.title, place: a.class.course.title, href: `/teach/${a.class.id}#ann-h` })),
    ...lessons.map((l) => ({ key: `l${l.id}`, at: l.publishedAt!, kind: "Lesson", who: "", text: l.title, place: l.module.course.title, href: `/admin/content/${l.module.course.id}#lesson-${l.id}` })),
    ...files.map((f) => ({ key: `f${f.id}`, at: f.createdAt, kind: "Lesson file", who: name(f.uploader), text: `${f.name}, in ${f.lesson!.title}`, place: f.lesson!.module.course.title, href: `/admin/content/${f.lesson!.module.course.id}#lesson-${f.lesson!.id}` })),
    ...assessments.map((a) => ({ key: `s${a.id}`, at: a.createdAt, kind: "Assessment", who: "", text: a.title, place: a.class.course.title, href: `/teach/${a.class.id}/assessments/${a.id}` })),
    ...submissions.map((s) => ({ key: `h${s.id}`, at: s.submittedAt!, kind: "Work handed in", who: s.enrolment.user.name, text: s.assessment.title, place: s.assessment.class.course.title, href: `/teach/${s.assessment.class.id}/assessments/${s.assessment.id}` })),
  ];
  return rows.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, LATEST);
}
