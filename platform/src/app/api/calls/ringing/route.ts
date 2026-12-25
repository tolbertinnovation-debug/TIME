import { ringingFor } from "@/lib/class-call";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

// The open platform asks this every few seconds, to show a call that is coming in.
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ring: null }, { status: 401 });
  return Response.json({ ring: await ringingFor(user) }, { headers: { "Cache-Control": "no-store" } });
}
