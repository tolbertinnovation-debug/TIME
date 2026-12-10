import { describe, expect, it } from "vitest";
import { canBeBlocked, cleanBio, initials, isJpeg, photoProblem, photoUrl, PHOTO_MAX_BYTES, BIO_MAX } from "../../src/lib/people-rules";

const jpeg = (size: number) => { const b = new Uint8Array(size); b.set([0xff, 0xd8, 0xff, 0xe0]); return b; };

describe("profile photos", () => {
  it("accepts only a JPEG of a sensible size", () => {
    expect(isJpeg(jpeg(2000))).toBe(true);
    expect(photoProblem(jpeg(2000))).toBeNull();
    expect(photoProblem(new Uint8Array())).toBe("empty");
    expect(photoProblem(jpeg(PHOTO_MAX_BYTES + 1))).toBe("too-big");
    // A web page or a PNG pretending to be a photo is refused.
    expect(photoProblem(new TextEncoder().encode("<html><script>alert(1)</script></html>".padEnd(200, " ")))).toBe("not-jpeg");
    const png = new Uint8Array(500); png.set([0x89, 0x50, 0x4e, 0x47]);
    expect(photoProblem(png)).toBe("not-jpeg");
  });

  it("gives each new photo its own address, so phones do not show an old copy", () => {
    expect(photoUrl("u1", null)).toBeNull();
    expect(photoUrl("u1", new Date(1_000))).toBe("/api/photo/u1?v=1000");
    expect(photoUrl("u1", new Date(2_000))).not.toBe(photoUrl("u1", new Date(1_000)));
  });
});

describe("about me", () => {
  it("is trimmed, without runs of blank lines, and kept short", () => {
    expect(cleanBio("  Hello  \r\n\r\n\r\n\r\nI teach in Kakata.  ")).toBe("Hello\n\nI teach in Kakata.");
    expect(cleanBio("x".repeat(BIO_MAX + 50))).toHaveLength(BIO_MAX);
    expect(cleanBio("   ")).toBe("");
  });
});

describe("people", () => {
  it("shows initials when there is no photo", () => {
    expect(initials("Ama Kollie")).toBe("AK");
    expect(initials("Ama Sackie Kollie")).toBe("AK");
    expect(initials("ama")).toBe("A");
    expect(initials("  ")).toBe("?");
  });

  it("lets students block students, but never staff", () => {
    expect(canBeBlocked("STUDENT")).toBe(true);
    for (const role of ["LECTURER", "FACILITATOR", "REGISTRAR", "FINANCE", "LEADERSHIP", "ADMIN"]) expect(canBeBlocked(role)).toBe(false);
  });
});
