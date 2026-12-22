// Photos and voice notes in chats: the rules, used by the phone and the server alike.
export type MediaKind = "photo" | "voice";
export type ChatFileRef = { id: string; kind: MediaKind; seconds: number | null; wave: string | null };

// The message's words when it carries a file: shown in chat lists and notifications.
export const MEDIA_LABEL: Record<MediaKind, string> = { photo: "📷 Photo", voice: "🎤 Voice message" };
export const VOICE_SECONDS = 120;
// The sound wave is kept as one digit (0 to 9) for each bar.
export const WAVE_BARS = 36;
export function waveOf(levels: number[]): string {
  if (!levels.length) return "";
  const bars = Array.from({ length: WAVE_BARS }, (_, i) => {
    const from = Math.floor((i * levels.length) / WAVE_BARS);
    return Math.max(0, ...levels.slice(from, Math.max(from + 1, Math.floor(((i + 1) * levels.length) / WAVE_BARS))));
  });
  const top = Math.max(0.01, ...bars);
  return bars.map((b) => Math.min(9, Math.round((b / top) * 9))).join("");
}
export const PHOTO_MAX = 900_000;
export const VOICE_MAX = 1_500_000;
export const PHOTO_SIDE = 1280;
export const FILES_PER_HOUR = { student: 30, staff: 100 };

export const fileUrl = (id: string) => `/api/chat-file/${id}`;
export const clockOf = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

// What the bytes really are, whatever the sender says. Null for anything not allowed.
export function mediaType(kind: MediaKind, b: Uint8Array): string | null {
  const at = (offset: number, text: string) => [...text].every((c, i) => b[offset + i] === c.charCodeAt(0));
  if (b.length < 100) return null;
  if (kind === "photo") return b.length <= PHOTO_MAX && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? "image/jpeg" : null;
  if (b.length > VOICE_MAX) return null;
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "audio/webm";
  if (at(4, "ftyp")) return "audio/mp4";
  return at(0, "OggS") ? "audio/ogg" : null;
}
