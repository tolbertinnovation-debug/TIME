import { markSeen } from "@/lib/presence";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

// The open app calls this now and then, to show its person as active.
export async function POST() {
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 401 });
  await markSeen(user.id);
  return new Response(null, { status: 204 });
}
