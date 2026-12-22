import { chatPlace } from "@/lib/class-chat";
import { prisma } from "@/lib/db";
import { getCurrentUser, type CurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

// Only someone who can read a message carrying the file may open it. A removed message's file is
// no longer handed out.
async function maySee(user: CurrentUser, fileId: string): Promise<boolean> {
  if (await prisma.conversationMessage.findFirst({ where: { fileId, conversation: { members: { some: { userId: user.id } } } }, select: { id: true } })) return true;
  if (await prisma.communityMessage.findFirst({ where: { fileId, hiddenAt: null }, select: { id: true } })) return true;
  const inClass = await prisma.classChatMessage.findFirst({ where: { fileId, hiddenAt: null }, select: { classId: true } });
  return Boolean(inClass && (await chatPlace(user, inClass.classId)));
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 401 });
  const { id } = await params;
  if (!(await maySee(user, id))) return new Response(null, { status: 404 });
  const file = await prisma.chatFile.findUnique({ where: { id }, select: { data: true, mime: true } });
  if (!file) return new Response(null, { status: 404 });
  const bytes = new Uint8Array(file.data);
  const headers: Record<string, string> = {
    "Content-Type": file.mime,
    "Accept-Ranges": "bytes",
    // Kept briefly on the person's own device only, so a removed message soon goes there too.
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Content-Disposition": "inline",
  };
  // Some phones ask for a recording a piece at a time.
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, bytes.length - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1;
    if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${bytes.length}` } });
    return new Response(bytes.slice(start, end + 1), { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${bytes.length}`, "Content-Length": String(end - start + 1) } });
  }
  return new Response(bytes, { headers: { ...headers, "Content-Length": String(bytes.length) } });
}
