import { ERASED_NAME } from "@/lib/account-deletion";
import { prisma } from "@/lib/db";
import { erasedEmail } from "@/lib/phone";

// The steps that delete an account, for one transaction. Personal details and sign-in go; academic
// and fee records stay, under the name "Deleted account".
export const eraseSteps = (id: string) => [
  prisma.user.update({ where: { id }, data: { name: ERASED_NAME, email: erasedEmail(id), emailVerified: false, image: null, phone: null, phoneKey: null, bio: null, county: null, photoAt: null, status: "SUSPENDED" as const } }),
  prisma.session.deleteMany({ where: { userId: id } }),
  prisma.account.deleteMany({ where: { userId: id } }),
  prisma.userPhoto.deleteMany({ where: { userId: id } }),
  prisma.chatFile.deleteMany({ where: { uploaderId: id } }),
  prisma.lessonFile.deleteMany({ where: { uploaderId: id, lessonId: null } }),
  prisma.notification.deleteMany({ where: { userId: id } }),
  prisma.courseInterest.deleteMany({ where: { userId: id } }),
  prisma.classStaff.deleteMany({ where: { userId: id } }),
];
