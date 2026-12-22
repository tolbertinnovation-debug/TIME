import { z } from "zod";
import { sendChat } from "@/lib/messages";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const schema = z.object({
  clientId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
  conversationId: z.string().max(64).optional(),
  toUserId: z.string().max(64).optional(),
  body: z.string().max(20_000),
});

// Sends a chat message from the chat screen, including those written while there was no connection.
export async function POST(request: Request) {
  // Only the platform's own pages may send: JSON from another site is stopped by the browser,
  // and this refuses anything else that arrives with a different origin.
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return Response.json({ ok: false, error: "Not allowed." }, { status: 403 });
  if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json({ ok: false, error: "Not allowed." }, { status: 415 });
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, error: "Please sign in again." }, { status: 401 });
  const input = schema.safeParse(await request.json().catch(() => null));
  if (!input.success) return Response.json({ ok: false, error: "That message could not be read." }, { status: 400 });
  const { clientId, conversationId, toUserId, body } = input.data;
  const sent = await sendChat(user, { conversationId, toUserId }, body, clientId);
  return Response.json(sent, { status: sent.ok ? 200 : sent.status, headers: { "Cache-Control": "no-store" } });
}
