import { describe, expect, it } from "vitest";
import { applyWhen, defaultOpensOn, dueToOpen, takingApplications, today } from "../../src/lib/intake-rules";
import { safeNext } from "../../src/lib/action-helpers";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const march = { status: "PLANNED" as const, opensOn: d("2026-09-08"), registerBy: d("2027-01-04"), startDate: d("2027-03-08") };

describe("intake opening", () => {
  it("opens on its opening day, not before, and never once classes have started", () => {
    expect(dueToOpen(march, d("2026-09-07"))).toBe(false);
    expect(dueToOpen(march, d("2026-09-08"))).toBe(true);
    expect(dueToOpen(march, d("2027-03-08"))).toBe(false);
    expect(dueToOpen({ ...march, opensOn: null }, d("2026-12-11"))).toBe(false);
    expect(dueToOpen({ ...march, status: "CLOSED" }, d("2026-12-11"))).toBe(false);
  });

  it("takes applications until the end of the register-by day, or until classes start", () => {
    const open = { ...march, status: "OPEN" as const };
    expect(takingApplications(open, d("2027-01-04"))).toBe(true);
    expect(takingApplications(open, d("2027-01-05"))).toBe(false);
    expect(takingApplications({ ...open, registerBy: null }, d("2027-03-08"))).toBe(true);
    expect(takingApplications({ ...open, registerBy: null }, d("2027-03-09"))).toBe(false);
    expect(takingApplications(march, d("2026-12-11"))).toBe(false);
  });

  it("tells visitors when applications open or that they have closed", () => {
    expect(applyWhen({ ...march, opensOn: d("2027-04-14") }, d("2026-12-11"))).toBe("Applications open on Wednesday, April 14, 2027.");
    expect(applyWhen({ ...march, opensOn: null }, d("2026-12-11"))).toBe("Applications open soon.");
    expect(applyWhen({ ...march, status: "OPEN" }, d("2027-02-01"))).toBe("Applications for this intake have closed.");
    expect(applyWhen({ ...march, status: "OPEN" }, d("2026-12-11"))).toBe("Applications are open.");
  });

  it("opens six months before classes start by default, and counts days in UTC", () => {
    expect(defaultOpensOn(d("2027-10-14")).toISOString().slice(0, 10)).toBe("2027-04-14");
    expect(today(new Date("2026-12-11T23:30:00Z")).toISOString()).toBe("2026-12-11T00:00:00.000Z");
  });
});

describe("where to go after signing in", () => {
  it("allows only the platform's own course and application pages", () => {
    expect(safeNext("/apply?course=professional--quickbooks")).toBe("/apply?course=professional--quickbooks");
    expect(safeNext("/catalogue/professional--quickbooks")).toBe("/catalogue/professional--quickbooks");
    for (const bad of ["https://evil.example", "//evil.example/apply", "/admin/users", "/applyx", "/apply\\\\evil", undefined, 5]) expect(safeNext(bad)).toBeNull();
  });
});
