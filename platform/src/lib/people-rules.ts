// Profiles, photos and the TIME Community: the rules, kept apart from the database so they can be tested on their own.

export const BIO_MAX = 300;
export const COUNTY_MAX = 60;
// Photos are made square and small on the person's own phone before they are sent, which keeps uploads
// quick on mobile data. The server accepts only a JPEG of at most this size.
export const PHOTO_SIZE = 320;
export const PHOTO_MAX_BYTES = 200_000;
// A student writing to other students reaches at most this many people in one go.
export const STUDENT_RECIPIENT_MAX = 20;
export const REPORT_MAX = 1000;

// Where a person's photo is served from. The time in the address changes with each new photo, so
// phones fetch the new one rather than showing an old copy.
export const photoUrl = (userId: string, photoAt: Date | null | undefined): string | null =>
  photoAt ? `/api/photo/${userId}?v=${photoAt.getTime()}` : null;

// A JPEG starts with FF D8 FF. Anything else (a web page, a script, another kind of file) is refused.
export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 100 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

export type PhotoProblem = "empty" | "too-big" | "not-jpeg";
export function photoProblem(bytes: Uint8Array): PhotoProblem | null {
  if (!bytes.length) return "empty";
  if (bytes.length > PHOTO_MAX_BYTES) return "too-big";
  return isJpeg(bytes) ? null : "not-jpeg";
}

// "About me": trimmed, without runs of blank lines, and no longer than allowed.
export function cleanBio(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, BIO_MAX);
}

// "Ama Kollie" -> "AK", for the round badge shown when there is no photo.
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

// Only students can be blocked: staff must always be able to reach a student about their studies.
export const canBeBlocked = (role: string) => role === "STUDENT";
