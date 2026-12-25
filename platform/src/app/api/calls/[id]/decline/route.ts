import { declineCall } from "@/lib/class-call";
import { getCurrentUser } from "@/lib/session";

// Decline on the TIME app's own ringing screen, with the platform closed.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 401 });
  await declineCall(user, (await params).id);
  return new Response(null, { status: 204 });
}
