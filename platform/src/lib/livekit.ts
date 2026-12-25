// Calls inside the platform are carried by LiveKit. Its three keys live only in the host's settings;
// without them, calls open in Jitsi Meet instead.
import { AccessToken, RoomServiceClient } from "livekit-server-sdk";

type Keys = { url: string; key: string; secret: string };

export function livekitKeys(env: Record<string, string | undefined> = process.env): Keys | null {
  // LiveKit's settings page shows the address without its "wss://", so it may come either way.
  const given = env.LIVEKIT_URL?.trim().replace(/\/$/, "").replace(/^https:/, "wss:");
  const url = given && /^[a-z0-9.-]+\.livekit\.cloud$/i.test(given) ? `wss://${given}` : given;
  const key = env.LIVEKIT_API_KEY?.trim(), secret = env.LIVEKIT_API_SECRET?.trim();
  return url && /^wss?:\/\//.test(url) && url !== "wss://cloud.livekit.io" && key && secret ? { url, key, secret } : null;
}

const service = (k: Keys) => new RoomServiceClient(k.url.replace(/^ws/, "http"), k.key, k.secret, { requestTimeout: 6 });

// Lets one person into one call. LiveKit is given only their id on the platform, not their name.
export async function callPass(room: string, userId: string): Promise<{ url: string; token: string } | null> {
  const k = livekitKeys();
  if (!k) return null;
  const pass = new AccessToken(k.key, k.secret, { identity: userId, ttl: "5m" });
  pass.addGrant({ roomJoin: true, room, canPublish: true, canSubscribe: true, canPublishData: false });
  return { url: k.url, token: await pass.toJwt() };
}

// Hangs up for everyone. The call is already marked as ended, so a failure here only delays it.
export async function closeRoom(room: string) {
  const k = livekitKeys();
  if (k) await service(k).deleteRoom(room).catch(() => {});
}

// The ids of the people in a call now, or null when LiveKit cannot say.
export async function whoIsIn(room: string): Promise<string[] | null> {
  const k = livekitKeys();
  if (!k) return null;
  try {
    return (await service(k).listParticipants(room)).map((p) => p.identity);
  } catch (e) {
    // LiveKit answers "not found" for a call everybody has left.
    return (e as { code?: string; status?: number }).code === "not_found" || (e as { status?: number }).status === 404 ? [] : null;
  }
}

// For System health: whether calls work inside the platform.
export async function callsHealth(): Promise<"off" | "ok" | "failing"> {
  const k = livekitKeys();
  if (!k) return "off";
  return service(k).listRooms(["time-health-check"]).then(() => "ok" as const, () => "failing" as const);
}
