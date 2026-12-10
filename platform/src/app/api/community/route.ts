import { communityItems, communityLocked, markCommunityRead } from "@/lib/community";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

// An open Community page asks every few seconds for what changed since it last asked.
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "signed-out" }, { status: 401 });
  const raw = new URL(request.url).searchParams.get("since");
  const since = raw && !Number.isNaN(Date.parse(raw)) ? new Date(raw) : undefined;
  const now = new Date();
  const [messages, locked] = await Promise.all([communityItems(user.id, since), communityLocked()]);
  if (messages.length || !since) await markCommunityRead(user.id);
  return Response.json({ messages, locked, now: now.toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
