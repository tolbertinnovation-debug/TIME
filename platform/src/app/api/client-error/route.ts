import { z } from "zod";
import { prisma } from "@/lib/db";
import { recordFault } from "@/lib/faults";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";
const body = z.object({ path: z.string().max(500), message: z.string().max(4000) });
// New kinds of fault accepted from phones in an hour, so nobody can fill the list.
const NEW_PER_HOUR = 20;

// A page that failed on someone's phone reports it here. Who they are is not kept.
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).host !== request.headers.get("host")) return new Response(null, { status: 403 });
  if (!(await getCurrentUser())) return new Response(null, { status: 401 });
  const input = body.safeParse(await request.json().catch(() => null));
  if (!input.success) return new Response(null, { status: 400 });
  const fresh = await prisma.appError.count({ where: { source: "phone", firstAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } } });
  if (fresh < NEW_PER_HOUR) await recordFault("phone", input.data.path, input.data.message);
  return new Response(null, { status: 204 });
}
