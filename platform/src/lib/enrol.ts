// Puts a student in a class: the same steps whether their application was approved or the office added them.
import { UserProblem } from "@/lib/action-helpers";
import { studentNumber } from "@/lib/academics";
import type { Prisma } from "@/generated/prisma/client";

export async function enrolStudent(tx: Prisma.TransactionClient, userId: string, classId: string, county?: string) {
  const cls = await tx.courseClass.findUnique({
    where: { id: classId },
    include: { course: true, intake: true, _count: { select: { enrolments: { where: { status: "ACTIVE" } } } } },
  });
  if (!cls) throw new UserProblem("That class no longer exists.");
  if (cls.capacity !== null && cls._count.enrolments >= cls.capacity) throw new UserProblem("That class is full. Raise its capacity or reject the application.");
  const before = await tx.enrolment.findUnique({ where: { userId_classId: { userId, classId } } });
  const enrolment = await tx.enrolment.upsert({ where: { userId_classId: { userId, classId } }, create: { userId, classId }, update: { status: "ACTIVE" } });
  // A new enrolment is charged the course's tuition. Re-joining a class is not charged twice.
  if (!before && cls.course.tuitionUsd) {
    await tx.charge.create({ data: { enrolmentId: enrolment.id, kind: "TUITION", description: `Tuition: ${cls.course.title}, ${cls.intake.name}`, amountCents: cls.course.tuitionUsd * 100 } });
  }
  const student = await tx.user.findUniqueOrThrow({ where: { id: userId } });
  let number = student.studentNumber;
  if (!number) {
    const [{ n }] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('student_number_seq') AS n`;
    number = studentNumber(new Date().getUTCFullYear(), Number(n));
  }
  await tx.user.update({ where: { id: userId }, data: { studentNumber: number, county: county ?? student.county } });
  return { student, number, cls };
}

// Takes out an enrolment that has nothing recorded on it, such as a student added by mistake, together
// with its charge. The condition is part of the deletion, so nothing recorded in the same moment is lost.
export async function deleteUnusedEnrolment(tx: Pick<Prisma.TransactionClient, "enrolment">, id: string): Promise<boolean> {
  const none = { none: {} };
  return (await tx.enrolment.deleteMany({ where: { id, evaluatedAt: null, payments: none, refunds: none, progress: none, attendance: none, submissions: none, result: null, certificate: null, sponsorship: null } })).count > 0;
}
