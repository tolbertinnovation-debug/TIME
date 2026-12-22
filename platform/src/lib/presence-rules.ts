// "Active now" and "Active 5m ago": how recently someone was using the platform.
// An open app says so every minute, so a little over two minutes of silence means they have gone.
export const ONLINE_FOR = 150_000;
export type Presence = { online: boolean; seen: string };
export const AWAY: Presence = { online: false, seen: "" };

export function presence(lastSeenAt: Date | null | undefined, show: boolean, now = new Date()): Presence {
  if (!show || !lastSeenAt) return AWAY;
  const ago = now.getTime() - lastSeenAt.getTime();
  if (ago < ONLINE_FOR) return { online: true, seen: "Active now" };
  const minutes = Math.floor(ago / 60_000);
  if (minutes < 60) return { online: false, seen: `Active ${minutes}m ago` };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { online: false, seen: `Active ${hours}h ago` };
  const days = Math.floor(hours / 24);
  // After a week it says nothing.
  return days < 7 ? { online: false, seen: days === 1 ? "Active yesterday" : `Active ${days} days ago` } : AWAY;
}
