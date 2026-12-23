import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";
import { cleanMessage, cleanPlace, isNoise } from "@/lib/fault-rules";
import { notify } from "@/lib/notify";

const HOUR = 60 * 60 * 1000;
const KEEP_DAYS = 90;

// Writes a fault down and tells the administrators about a new kind of fault, at most once an hour.
// It never fails itself: the page that met the fault must not be made worse.
export async function recordFault(source: "server" | "phone", path: string, raw: string): Promise<void> {
  try {
    if (isNoise(raw)) return;
    const place = cleanPlace(path);
    const message = cleanMessage(raw);
    const id = createHash("sha256").update(`${source}|${place}|${message}`).digest("hex").slice(0, 32);
    const now = new Date();
    const seen = await prisma.appError.updateMany({ where: { id }, data: { count: { increment: 1 }, lastAt: now } });
    if (seen.count) return;
    await prisma.appError.create({ data: { id, source, place, message } });
    await prisma.appError.deleteMany({ where: { lastAt: { lt: new Date(now.getTime() - KEEP_DAYS * 24 * HOUR) } } });
    if (await prisma.appError.count({ where: { notifiedAt: { gte: new Date(now.getTime() - HOUR) } } })) return;
    await prisma.appError.update({ where: { id }, data: { notifiedAt: now } });
    const admins = await prisma.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
    await notify(admins.map((a) => a.id), { title: "TIME Learning met a new problem", body: `On ${place}. See System health for the details.`, href: "/admin/system" });
  } catch (error) {
    console.error("Could not record a fault", error);
  }
}
