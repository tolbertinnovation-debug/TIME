import { z } from "zod";
import { FILES_PER_HOUR, MEDIA_LABEL, mediaType, VOICE_MAX, VOICE_SECONDS, WAVE_BARS } from "@/lib/chat-media";
import { chatPlace } from "@/lib/class-chat";
import { communityPlace } from "@/lib/community";
import { prisma } from "@/lib/db";
import { isStaff } from "@/lib/message-rules";
import { sendChat } from "@/lib/messages";
import { sendToClass, sendToCommunity } from "@/lib/room-send";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const fields = z.object({
  kind: z.enum(["photo", "voice"]),
  target: z.enum(["conversation", "person", "class", "community"]),
  to: z.string().max(64).default(""),
  replyTo: z.string().max(64).default(""),
  seconds: z.coerce.number().min(0).max(VOICE_SECONDS + 2).default(0),
  wave: z.string().regex(new RegExp(`^[0-9]{0,${WAVE_BARS}}$`)).default(""),
});

const no = (status: number, error: string) => Response.json({ ok: false, error }, { status });

// Sends a photo or voice note to a private chat, a class chat or the TIME Community.
export async function POST(request: Request) {
  // Only the platform's own pages may send.
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).host !== request.headers.get("host")) return no(403, "Not allowed.");
  const user = await getCurrentUser();
  if (!user) return no(401, "Please sign in again.");
  if (Number(request.headers.get("content-length") ?? 0) > VOICE_MAX + 20_000) return no(413, "That file is too large.");
  const form = await request.formData().catch(() => null);
  const input = fields.safeParse(Object.fromEntries([...(form ?? [])].filter(([, v]) => typeof v === "string")));
  const file = form?.get("file");
  if (!input.success || !(file instanceof Blob)) return no(400, "That could not be read.");
  const { kind, target, to, replyTo, seconds, wave } = input.data;
  const data = new Uint8Array(await file.arrayBuffer());
  const mime = mediaType(kind, data);
  if (!mime) return no(400, kind === "photo" ? "That photo could not be used. Try another one." : "That recording could not be used. Please record it again.");

  const since = new Date(Date.now() - 60 * 60 * 1000);
  if ((await prisma.chatFile.count({ where: { uploaderId: user.id, createdAt: { gte: since } } })) >= FILES_PER_HOUR[isStaff(user.role) ? "staff" : "student"]) {
    return no(429, "You have sent a lot of photos and voice notes in the last hour. Please wait a little.");
  }
  const place = target === "class" ? await chatPlace(user, to) : null;
  if (target === "class" && !place) return no(403, "You are not part of this class chat.");

  const { id } = await prisma.chatFile.create({ data: { uploaderId: user.id, kind, mime, data, seconds: kind === "voice" ? Math.round(seconds) : null, wave: (kind === "voice" && wave) || null }, select: { id: true } });
  const label = MEDIA_LABEL[kind];
  let result: { ok: boolean; error?: string; conversationId?: string };
  try {
    if (target === "conversation" || target === "person") {
      result = await sendChat(user, target === "person" ? { toUserId: to } : { conversationId: to }, label, undefined, id);
    } else {
      const sent = target === "class"
        ? await sendToClass(user, place!, to, label, replyTo || null, id)
        : await sendToCommunity(user, communityPlace(user), label, replyTo || null, false, id);
      result = "ok" in sent ? { ok: true } : { ok: false, error: sent.error };
    }
  } finally {
    // A file that ended up in no message is not kept.
    await prisma.chatFile.deleteMany({ where: { id, conversationMessages: { none: {} }, classMessages: { none: {} }, communityMessages: { none: {} } } });
  }
  return Response.json(result, { status: result.ok ? 200 : 403 });
}
