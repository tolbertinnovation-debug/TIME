// Files in lessons: the rules, used by the phone and the server alike.
export type LessonFileKind = "photo" | "document" | "video" | "voice";
export type LessonFileRef = { id: string; kind: LessonFileKind; name: string; size: number; seconds: number | null; wave: string | null };

const MB = 1024 * 1024;
export const PART = 3 * MB;
export const FILES_PER_LESSON = 8;
export const FILES_PER_DAY = 60;
export const RECORDING_SECONDS = 600;
export const MAX_SIZE: Record<LessonFileKind, number> = { photo: MB, document: 10 * MB, video: 25 * MB, voice: 6 * MB };
export const KIND_LABEL: Record<LessonFileKind, string> = { photo: "Photo", document: "Document", video: "Video", voice: "Recording" };

// Documents that phones and computers in class can open. The name's ending and the bytes must agree.
const OFFICE = "application/vnd.openxmlformats-officedocument.";
const DOCUMENTS: Record<string, { mime: string; start: number[] }> = {
  pdf: { mime: "application/pdf", start: [0x25, 0x50, 0x44, 0x46] },
  docx: { mime: `${OFFICE}wordprocessingml.document`, start: [0x50, 0x4b, 3, 4] },
  pptx: { mime: `${OFFICE}presentationml.presentation`, start: [0x50, 0x4b, 3, 4] },
  xlsx: { mime: `${OFFICE}spreadsheetml.sheet`, start: [0x50, 0x4b, 3, 4] },
  doc: { mime: "application/msword", start: [0xd0, 0xcf, 0x11, 0xe0] },
  ppt: { mime: "application/vnd.ms-powerpoint", start: [0xd0, 0xcf, 0x11, 0xe0] },
  xls: { mime: "application/vnd.ms-excel", start: [0xd0, 0xcf, 0x11, 0xe0] },
};
export const DOCUMENT_ACCEPT = Object.entries(DOCUMENTS).flatMap(([end, d]) => [d.mime, `.${end}`]).join(",");
export const endingOf = (name: string) => /\.([a-z0-9]{1,5})$/i.exec(name)?.[1].toLowerCase() ?? "";

export const lessonFileUrl = (id: string) => `/api/lesson-file/${id}`;
export const sizeOf = (bytes: number) => (bytes < MB ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / MB).toFixed(1)} MB`);
export const partsOf = (size: number) => Math.ceil(size / PART);

// A name safe to show and to save under.
export const cleanName = (name: string) => name.normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069"\\/:*?<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(-120) || "File";

// What the first bytes really are, whatever the sender says. Null for anything not allowed.
export function lessonMime(kind: LessonFileKind, name: string, b: Uint8Array): string | null {
  const starts = (bytes: number[], from = 0) => bytes.every((v, i) => b[from + i] === v);
  const webm = starts([0x1a, 0x45, 0xdf, 0xa3]), mp4 = starts([0x66, 0x74, 0x79, 0x70], 4);
  if (kind === "photo") return starts([0xff, 0xd8, 0xff]) ? "image/jpeg" : null;
  if (kind === "video") return webm ? "video/webm" : mp4 ? "video/mp4" : null;
  if (kind === "voice") return webm ? "audio/webm" : mp4 ? "audio/mp4" : starts([0x4f, 0x67, 0x67, 0x53]) ? "audio/ogg" : null;
  const doc = DOCUMENTS[endingOf(name)];
  return doc && starts(doc.start) ? doc.mime : null;
}

export const fileIds = (list: string | undefined | null) => [...new Set((list ?? "").split(",").filter((id) => /^[a-z0-9]{10,40}$/.test(id)))];
