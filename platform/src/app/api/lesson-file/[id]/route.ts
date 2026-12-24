import { prisma } from "@/lib/db";
import { maySeeLessonFile } from "@/lib/lesson-files";
import { lessonMime, PART, partsOf, type LessonFileKind } from "@/lib/lesson-media";
import { fromHere } from "@/lib/same-origin";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ id: string }> };
const no = (status: number, error: string) => Response.json({ error }, { status });

async function part(fileId: string, n: number): Promise<Uint8Array<ArrayBuffer>> {
  const row = await prisma.lessonFilePart.findUnique({ where: { fileId_n: { fileId, n } }, select: { data: true } });
  if (!row) throw new Error("A part of a lesson file is missing.");
  return new Uint8Array(row.data);
}

// Receives one part. The first shows what the file really is; the last makes it ready to use.
export async function PUT(request: Request, { params }: Params) {
  if (!fromHere(request)) return no(403, "Not allowed.");
  const user = await getCurrentUser();
  if (!user) return no(401, "Please sign in again.");
  const { id } = await params;
  const n = Number(new URL(request.url).searchParams.get("n"));
  const file = await prisma.lessonFile.findFirst({ where: { id, uploaderId: user.id, lessonId: null, ready: false } });
  if (!file) return no(404, "That file is no longer here. Please add it again.");
  const last = partsOf(file.size) - 1;
  if (!Number.isInteger(n) || n < 0 || n > last) return no(400, "That file could not be read.");
  const expected = n === last ? file.size - last * PART : PART;
  if (Number(request.headers.get("content-length") ?? 0) > PART) return no(413, "That file is too large.");
  const data = new Uint8Array(await request.arrayBuffer());
  if (data.length !== expected) return no(400, "Part of the file did not arrive. Please try again.");
  if (n === 0) {
    const mime = lessonMime(file.kind as LessonFileKind, file.name, data);
    if (!mime) {
      await prisma.lessonFile.delete({ where: { id } });
      return no(400, file.kind === "document" ? "Choose a PDF, Word, PowerPoint or Excel file." : `That ${file.kind === "voice" ? "recording" : file.kind} cannot be used. Try another one.`);
    }
    await prisma.lessonFile.update({ where: { id }, data: { mime } });
  }
  await prisma.lessonFilePart.upsert({ where: { fileId_n: { fileId: id, n } }, create: { fileId: id, n, size: data.length, data }, update: { size: data.length, data } });
  const ready = (await prisma.lessonFilePart.count({ where: { fileId: id } })) === last + 1;
  if (ready) await prisma.lessonFile.update({ where: { id }, data: { ready } });
  return Response.json({ ready });
}

// Takes back a file that is not in a lesson yet.
export async function DELETE(request: Request, { params }: Params) {
  if (!fromHere(request)) return no(403, "Not allowed.");
  const user = await getCurrentUser();
  if (!user) return no(401, "Please sign in again.");
  await prisma.lessonFile.deleteMany({ where: { id: (await params).id, uploaderId: user.id, lessonId: null } });
  return Response.json({ ok: true });
}

export async function GET(request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 401 });
  const file = await prisma.lessonFile.findFirst({ where: { id: (await params).id, ready: true }, include: { lesson: { select: { status: true, module: { select: { courseId: true } } } } } });
  if (!file || !(await maySeeLessonFile(user, file))) return new Response(null, { status: 404 });
  const headers: Record<string, string> = {
    "Content-Type": file.mime,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=86400",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    // Documents are saved to the phone and open in its own app.
    "Content-Disposition": `${file.kind === "document" ? "attachment" : "inline"}; filename="${file.name.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
  };
  // Players ask for a piece at a time. Each answer ends where a part ends, and they then ask for the next.
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    const from = range[1] ? Number(range[1]) : Math.max(0, file.size - Number(range[2]));
    const asked = range[1] && range[2] ? Math.min(Number(range[2]), file.size - 1) : file.size - 1;
    if (from > asked) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${file.size}` } });
    const n = Math.floor(from / PART);
    const to = Math.min(asked, (n + 1) * PART - 1);
    const bytes = (await part(file.id, n)).slice(from - n * PART, to - n * PART + 1);
    return new Response(bytes, { status: 206, headers: { ...headers, "Content-Range": `bytes ${from}-${to}/${file.size}`, "Content-Length": String(bytes.length) } });
  }
  let n = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (n >= partsOf(file.size)) return controller.close();
      controller.enqueue(await part(file.id, n++));
    },
  });
  return new Response(body, { headers: { ...headers, "Content-Length": String(file.size) } });
}
