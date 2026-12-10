import { describe, expect, it } from "vitest";
import { ROLES } from "../../src/lib/permissions";
import { PLATFORM_GUIDE, staffAskSchema, staffMessages, SUGGESTIONS } from "../../src/lib/staff-assistant";

describe("staff assistant", () => {
  it("stays inside Grandpa AI's limits even with a long conversation", () => {
    const long = "x".repeat(2000);
    const ask = staffAskSchema.parse({ question: "q".repeat(1500), history: Array.from({ length: 8 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", text: long })) });
    const messages = staffMessages(ask, "LECTURER", "s".repeat(9000));
    expect(Math.max(...messages.map((m) => m.content.length))).toBeLessThanOrEqual(8000);
    expect(messages.reduce((n, m) => n + m.content.length, 0)).toBeLessThanOrEqual(24000);
    expect(messages.at(-1)).toEqual({ role: "user", content: ask.question });
    expect(messages[0].content).toContain("Lecturer");
  });

  it("knows the platform and has suggestions for every staff role", () => {
    expect(PLATFORM_GUIDE.length).toBeLessThan(7800);
    for (const words of ["Messages", "Save attendance", "Confirm payment", "Send for approval"]) expect(PLATFORM_GUIDE).toContain(words);
    for (const role of ROLES) expect(SUGGESTIONS[role].length > 0).toBe(role !== "STUDENT");
  });

  it("refuses questions that are empty or far too long", () => {
    expect(staffAskSchema.safeParse({ question: " " }).success).toBe(false);
    expect(staffAskSchema.safeParse({ question: "x".repeat(1501) }).success).toBe(false);
  });
});
