import { describe, expect, it } from "vitest";
import { cleanMessage, cleanPlace, isNoise } from "../../src/lib/fault-rules";

describe("what is written down about a fault", () => {
  it("keeps the kind of page, not whose", () => {
    expect(cleanPlace("/messages/cmj4k2x9d0001abcd?x=1#latest")).toBe("/messages/[id]");
    expect(cleanPlace("/classroom/[classId]")).toBe("/classroom/[classId]");
    expect(cleanPlace("/")).toBe("/");
  });
  it("leaves out emails, phone numbers, record codes, addresses and long quoted text", () => {
    const text = cleanMessage("Invalid call:\n\nFailed for ama@example.test, 0777 123 456, cmj4k2x9d0001abcdefgh at https://x.test/a \"a private message somebody wrote here\"");
    expect(text).toBe('Failed for [email] [number], [id] at [address] "[text]"');
    expect(cleanMessage("x ".repeat(500)).length).toBeLessThanOrEqual(240);
  });
  it("ignores lost connections and browser noise", () => {
    for (const m of ["Failed to fetch", "aborted", "Script error.", "", "ResizeObserver loop limit exceeded"]) expect(isNoise(m)).toBe(true);
    expect(isNoise("Cannot read properties of undefined (reading 'name')")).toBe(false);
  });
});
