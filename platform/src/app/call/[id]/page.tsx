import Link from "next/link";
import { CallScreen } from "@/components/call-screen";
import { openCall } from "@/lib/class-call";
import { livekitKeys } from "@/lib/livekit";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Call" };

export default async function Call({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const call = livekitKeys() ? await openCall(user, id) : null;
  if (!call) {
    return (
      <div className="card stack" style={{ maxWidth: 520 }}>
        <h1>This call is over</h1>
        <p>It has ended, or it is not a call you can join.</p>
        <div><Link className="btn" href="/messages">Go to Messages</Link></div>
      </div>
    );
  }
  // The room's private name stays on the server.
  const { room: _room, ...shown } = call;
  void _room;
  return <CallScreen me={user.id} call={shown} />;
}
