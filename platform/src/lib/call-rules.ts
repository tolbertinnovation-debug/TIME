// Voice and video calls in class chats and private conversations. The call itself takes place on Jitsi Meet, a free outside
// service: the platform makes a private room for each call and gives the link only to the people of that chat.
export type CallKind = "VOICE" | "VIDEO";
export const isCallKind = (v: unknown): v is CallKind => v === "VOICE" || v === "VIDEO";
export const CALL_LABEL: Record<CallKind, string> = { VOICE: "Voice call", VIDEO: "Video call" };

// A call nobody ended stops being shown after this long.
export const CALL_HOURS = 4;

// A voice call starts with cameras off, which also saves data.
export const callUrl = (room: string, kind: CallKind) =>
  `https://meet.jit.si/${encodeURIComponent(room)}${kind === "VOICE" ? "#config.startAudioOnly=true&config.startWithVideoMuted=true" : ""}`;

// What the open chat shows about the call going on now.
export type LiveCall = { id: string; kind: CallKind; by: string; url: string };
