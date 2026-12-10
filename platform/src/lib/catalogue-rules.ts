// Rules for the public course catalogue: fees in US$ and LRD, and the search and filters.
// Pure functions, so they can be unit tested.

// The rate TIME's website uses to show fees in Liberian dollars.
export const LRD_PER_USD = 170;

export const PLANNED_NOTE = "How each course is taught is TIME's current plan. Special Education is already blended; the others are confirmed before each intake.";

export const lrd = (usd: number) => `LRD ${(usd * LRD_PER_USD).toLocaleString("en-US")}`;

export type FeeParts = { tuitionUsd: number | null; installments: number; programId: string };

// "US$175 (LRD 29,750)", plus how it can be paid. Null tuition means admissions sets it.
export function feeLines(c: FeeParts): { amount: string; detail: string } {
  if (c.tuitionUsd == null) return { amount: "Fee from admissions", detail: "Confirmed by admissions before you register." };
  const whole = c.programId === "c-certificate" ? " for the full program" : " per course";
  const parts = c.installments > 1 ? `, or ${c.installments} installments of US$${Math.round(c.tuitionUsd / c.installments)}` : "";
  return { amount: `US$${c.tuitionUsd}`, detail: `${lrd(c.tuitionUsd)}${whole}${parts}.` };
}

export const FEE_FILTERS = {
  "": "Any fee",
  "80": "US$80 or less",
  "125": "US$125 or less",
  "175": "US$175 or less",
  ask: "Fee from admissions",
} as const;
export type FeeFilter = keyof typeof FEE_FILTERS;

export type Filters = { q: string; school: string; fee: FeeFilter };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function readFilters(params: Record<string, string | string[] | undefined>, schools: string[]): Filters {
  const school = one(params.school);
  const fee = one(params.fee);
  return {
    q: one(params.q).trim().slice(0, 80),
    school: schools.includes(school) ? school : "",
    fee: fee in FEE_FILTERS ? (fee as FeeFilter) : "",
  };
}

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ");

export type Searchable = { title: string; schoolId: string; tuitionUsd: number | null; program: string; lecturer?: string | null };

// Every word typed must appear in the course, its program or its lecturer.
export function matches(c: Searchable, f: Filters): boolean {
  if (f.school && c.schoolId !== f.school) return false;
  if (f.fee === "ask" && c.tuitionUsd != null) return false;
  if (f.fee && f.fee !== "ask" && (c.tuitionUsd == null || c.tuitionUsd > Number(f.fee))) return false;
  if (!f.q) return true;
  const text = fold(`${c.title} ${c.program} ${c.lecturer ?? ""}`);
  return fold(f.q).split(/\s+/).filter(Boolean).every((w) => text.includes(w));
}

export const filtered = (f: Filters) => Boolean(f.q || f.school || f.fee);
