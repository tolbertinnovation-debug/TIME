// Voice and video calls in class chats and private conversations. The call takes place inside the
// platform when LiveKit is set up (see livekit.ts), and otherwise on Jitsi Meet, a free outside service.
// Each call has its own private room, open only to the people of that chat.
export type CallKind = "VOICE" | "VIDEO";
export const isCallKind = (v: unknown): v is CallKind => v === "VOICE" || v === "VIDEO";
export const CALL_LABEL: Record<CallKind, string> = { VOICE: "Voice call", VIDEO: "Video call" };

// A call nobody ended stops being shown after this long.
export const CALL_HOURS = 4;

// How long a call rings, and how long someone alone in a class or group call is waited with.
export const RING_SECONDS = 60;
export const ALONE_MINUTES = 10;

// On Jitsi Meet. A voice call starts with cameras off, which also saves data.
export const callUrl = (room: string, kind: CallKind) =>
  `https://meet.jit.si/${encodeURIComponent(room)}${kind === "VOICE" ? "#config.startAudioOnly=true&config.startWithVideoMuted=true" : ""}`;

// What the open chat shows about the call going on now.
export type LiveCall = { id: string; kind: CallKind; by: string; byId: string | null; inside: boolean; url: string };
