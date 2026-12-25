import { prisma } from "@/lib/db";
import { showsMessages } from "@/lib/push-config";
import { currentSessionId, getCurrentUser } from "@/lib/session";

// The TIME app gives its address at Google's notification service, so calls can ring and messages show on this phone.
export async function POST(req: Request) {
  const user = await getCurrentUser(), sessionId = user && (await currentSessionId());
  if (!sessionId) return new Response(null, { status: 401 });
  const { token } = await req.json().catch(() => ({}));
  if (typeof token !== "string" || !/^[\w:.-]{20,4096}$/.test(token)) return new Response(null, { status: 400 });
  // One phone, one sign-in: whoever signed in last on it is the one it rings for.
  await prisma.$transaction([
    prisma.pushDevice.deleteMany({ where: { OR: [{ token }, { sessionId }] } }),
    prisma.pushDevice.create({ data: { token, sessionId, messages: showsMessages(req.headers.get("user-agent")) } }),
  ]).catch((e) => { if (e?.code !== "P2002") throw e; }); // The same phone twice at once.
  return new Response(null, { status: 204 });
}
