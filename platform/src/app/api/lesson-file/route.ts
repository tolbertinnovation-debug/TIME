import { z } from "zod";
import { WAVE_BARS } from "@/lib/chat-media";
import { prisma } from "@/lib/db";
import { libraryRoom, mayAddLessonFiles } from "@/lib/lesson-files";
import { cleanName, endingOf, FILES_PER_DAY, KIND_LABEL, MAX_SIZE, RECORDING_SECONDS, sizeOf } from "@/lib/lesson-media";
import { fromHere } from "@/lib/same-origin";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const start = z.object({
  kind: z.enum(["photo", "document", "video", "voice"]),
  name: z.string().max(300),
  size: z.number().int().min(100, "That file is empty."),
  seconds: z.number().min(0).max(RECORDING_SECONDS + 5).default(0),
  wave: z.string().regex(new RegExp(`^[0-9]{0,${WAVE_BARS}}$`)).default(""),
});
const no = (status: number, error: string) => Response.json({ error }, { status });
const DAY = 86_400_000;

// Announces a file for a lesson. Its parts follow, one request each.
export async function POST(request: Request) {
  if (!fromHere(request)) return no(403, "Not allowed.");
  const user = await getCurrentUser();
  if (!user) return no(401, "Please sign in again.");
  if (!mayAddLessonFiles(user.role)) return no(403, "Only lecturers and administrators can add files to lessons.");
  const parsed = start.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return no(400, "That file could not be read.");
  const { kind, size, seconds, wave } = parsed.data;
  const name = cleanName(parsed.data.name);
  if (size > MAX_SIZE[kind]) return no(413, `That ${KIND_LABEL[kind].toLowerCase()} is ${sizeOf(size)}. The most is ${sizeOf(MAX_SIZE[kind])}.${kind === "video" ? " Put longer videos on YouTube and paste the link in the lesson." : ""}`);
  if (kind === "document" && !endingOf(name)) return no(400, "Choose a PDF, Word, PowerPoint or Excel file.");

  // Files that never reached a lesson are not kept.
  await prisma.lessonFile.deleteMany({ where: { lessonId: null, createdAt: { lt: new Date(Date.now() - DAY) } } });
  if ((await prisma.lessonFile.count({ where: { uploaderId: user.id, createdAt: { gte: new Date(Date.now() - DAY) } } })) >= FILES_PER_DAY) return no(429, "You have added a lot of files today. Please continue tomorrow.");
  const used = (await prisma.lessonFile.aggregate({ _sum: { size: true } }))._sum.size ?? 0;
  if (used + size > libraryRoom()) return no(507, "The space for lesson files is full. Please tell an administrator.");

  const { id } = await prisma.lessonFile.create({ data: { uploaderId: user.id, kind, name, mime: "", size, seconds: kind === "voice" ? Math.round(seconds) : null, wave: (kind === "voice" && wave) || null }, select: { id: true } });
  return Response.json({ id });
}
