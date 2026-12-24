import { describe, expect, it } from "vitest";
import { canStillEdit, dayLabel, splitLinks } from "../../src/lib/chat-text";

describe("class chat text", () => {
  it("lets a message be corrected for fifteen minutes", () => {
    const sent = new Date("2027-01-04T10:00:00Z");
    expect(canStillEdit(sent, new Date("2027-01-04T10:14:59Z"))).toBe(true);
    expect(canStillEdit(sent, new Date("2027-01-04T10:15:00Z"))).toBe(false);
  });

  it("finds web links without treating the message as HTML", () => {
    expect(splitLinks("Notes at https://example.com/a?b=1. See you")).toEqual([
      { text: "Notes at " }, { text: "https://example.com/a?b=1", href: "https://example.com/a?b=1" }, { text: ". See you" },
    ]);
    expect(splitLinks("<b>hi</b> javascript:alert(1)")).toEqual([{ text: "<b>hi</b> javascript:alert(1)" }]);
    expect(splitLinks("")).toEqual([]);
  });

  it("labels days by the Liberia calendar", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    expect(dayLabel(new Date("2026-12-10T08:00:00Z"), now)).toBe("Today");
    expect(dayLabel(new Date("2026-12-09T23:30:00Z"), now)).toBe("Yesterday");
    expect(dayLabel(new Date("2026-12-07T10:00:00Z"), now)).toBe("Monday 7 December");
  });
});
