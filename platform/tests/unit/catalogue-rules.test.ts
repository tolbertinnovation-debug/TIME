import { describe, expect, it } from "vitest";
import { catalogueHref, feeLines, filtered, lrd, matches, pageNumbers, pageOf, readFilters } from "../../src/lib/catalogue-rules";

const course = (o: Partial<{ title: string; schoolId: string; tuitionUsd: number | null; program: string; lecturer: string | null }> = {}) => ({
  title: "QuickBooks", schoolId: "business-media", tuitionUsd: 175, program: "Diploma Programs", lecturer: null, ...o,
});
const all = { q: "", school: "", fee: "" as const };

describe("fees", () => {
  it("shows Liberian dollars at the website's rate", () => {
    expect(lrd(80)).toBe("LRD 13,600");
    expect(lrd(125)).toBe("LRD 21,250");
    expect(lrd(175)).toBe("LRD 29,750");
  });
  it("describes installments and the whole-program fee", () => {
    expect(feeLines({ tuitionUsd: 80, installments: 2, programId: "c-certificate" })).toEqual({ amount: "US$80", detail: "LRD 13,600 for the full program, or 2 installments of US$40." });
    expect(feeLines({ tuitionUsd: 175, installments: 1, programId: "diploma" }).detail).toBe("LRD 29,750 per course.");
    expect(feeLines({ tuitionUsd: null, installments: 1, programId: "science-lab" }).amount).toBe("Fee from admissions");
  });
});

describe("filters", () => {
  it("reads only known schools and fee choices", () => {
    expect(readFilters({ q: "  biology ", school: "nowhere", fee: "999" }, ["ministry"])).toEqual({ q: "biology", school: "", fee: "" });
    expect(readFilters({ school: "ministry", fee: "ask" }, ["ministry"])).toEqual({ q: "", school: "ministry", fee: "ask" });
    expect(filtered(all)).toBe(false);
  });
  it("matches every word in the title, program or lecturer, ignoring case, accents and &", () => {
    expect(matches(course(), { ...all, q: "quickbooks" })).toBe(true);
    expect(matches(course(), { ...all, q: "diploma QUICK" })).toBe(true);
    expect(matches(course(), { ...all, q: "quickbooks biology" })).toBe(false);
    expect(matches(course({ title: "Gender & Peace Studies" }), { ...all, q: "gender and peace" })).toBe(true);
    expect(matches(course({ lecturer: "Rev. Yekeku" }), { ...all, q: "yekeku" })).toBe(true);
  });
  it("filters by school and by fee", () => {
    expect(matches(course(), { ...all, school: "ministry" })).toBe(false);
    expect(matches(course(), { ...all, fee: "125" })).toBe(false);
    expect(matches(course({ tuitionUsd: 125 }), { ...all, fee: "125" })).toBe(true);
    expect(matches(course({ tuitionUsd: null }), { ...all, fee: "175" })).toBe(false);
    expect(matches(course({ tuitionUsd: null }), { ...all, fee: "ask" })).toBe(true);
    expect(matches(course(), { ...all, fee: "ask" })).toBe(false);
  });
});

describe("pages of courses", () => {
  it("shows 8 courses a page and keeps the page inside the list", () => {
    expect(pageOf(undefined, 41)).toEqual({ page: 1, pages: 6, from: 0, to: 8 });
    expect(pageOf("2", 41)).toEqual({ page: 2, pages: 6, from: 8, to: 16 });
    expect(pageOf("6", 41)).toEqual({ page: 6, pages: 6, from: 40, to: 41 });
    expect(pageOf("99", 41).page).toBe(6);
    expect(pageOf("0", 41).page).toBe(1);
    expect(pageOf("abc", 41).page).toBe(1);
    expect(pageOf("3", 0)).toEqual({ page: 1, pages: 1, from: 0, to: 0 });
  });
  it("keeps the search and filters in each page's address", () => {
    expect(catalogueHref(all, 1)).toBe("/catalogue#courses");
    expect(catalogueHref({ q: "health care", school: "", fee: "ask" }, 2)).toBe("/catalogue?q=health+care&fee=ask&page=2#courses");
  });
  it("offers every page number when there are few, and leaves gaps when there are many", () => {
    expect(pageNumbers(2, 6)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(pageNumbers(5, 12)).toEqual([1, null, 4, 5, 6, null, 12]);
    expect(pageNumbers(1, 12)).toEqual([1, 2, null, 12]);
  });
});
