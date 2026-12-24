import { describe, expect, it } from "vitest";
import { lessonTaskFor } from "../../src/lib/assistant-orders";
import { cleanName, fileIds, lessonMime, MAX_SIZE, PART, partsOf } from "../../src/lib/lesson-media";

const bytes = (...start: number[]) => new Uint8Array([...start, ...new Array(20).fill(0)]);

describe("files in lessons", () => {
  it("goes by what a file really is, not by its name", () => {
    expect(lessonMime("document", "notes.pdf", bytes(0x25, 0x50, 0x44, 0x46))).toBe("application/pdf");
    expect(lessonMime("document", "Slides.PPTX", bytes(0x50, 0x4b, 3, 4))).toContain("presentation");
    expect(lessonMime("document", "app.apk", bytes(0x50, 0x4b, 3, 4))).toBeNull();
    expect(lessonMime("document", "page.pdf", bytes(0x3c, 0x68, 0x74, 0x6d))).toBeNull();
    expect(lessonMime("photo", "a.jpg", bytes(0x3c, 0x73, 0x76, 0x67))).toBeNull();
    expect(lessonMime("video", "a.mov", bytes(0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70))).toBe("video/mp4");
    expect(lessonMime("voice", "Recording", bytes(0x1a, 0x45, 0xdf, 0xa3))).toBe("audio/webm");
  });
  it("keeps names safe, and reads the list of files", () => {
    expect(cleanName('../../a"b\r\n\u202Efdp.exe')).toBe(".. .. a b fdp.exe");
    expect(cleanName("  ")).toBe("File");
    expect(fileIds("cabcdefghij1,cabcdefghij1,' OR 1,")).toEqual(["cabcdefghij1"]);
    expect(partsOf(MAX_SIZE.video)).toBe(9);
    expect(partsOf(PART)).toBe(1);
  });
  it("opens a lesson form when files were attached", () => {
    expect(lessonTaskFor("Create a lesson about keeping records with this", [], "LECTURER")).toEqual([{ kind: "write_lesson", args: { title: "Keeping records" } }]);
    expect(lessonTaskFor("add these to my lesson about Invoices", [], "ADMIN")).toEqual([{ kind: "add_to_lesson", args: { lesson: "Invoices" } }]);
    expect(lessonTaskFor("Make a lesson with these files", [], "LECTURER")).toEqual([{ kind: "write_lesson", args: {} }]);
    expect(lessonTaskFor("hello", [], "FINANCE")).toEqual([]);
    const given = [{ kind: "write_lesson" as const, args: { title: "X" } }];
    expect(lessonTaskFor("lesson", given, "LECTURER")).toBe(given);
  });
});
