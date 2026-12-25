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
  return wordsMatch(`${c.title} ${c.program} ${c.lecturer ?? ""}`, f.q);
}

// Every word typed appears somewhere in the text, whatever the capitals or accents.
export function wordsMatch(text: string, typed: string): boolean {
  const folded = fold(text);
  return fold(typed).split(/\s+/).filter(Boolean).every((w) => folded.includes(w));
}

export const filtered = (f: Filters) => Boolean(f.q || f.school || f.fee);

// The course list shows a few courses at a time, so students are not faced with every course at once.
export const COURSES_PER_PAGE = 8;

export type Paging = { page: number; pages: number; from: number; to: number };

// Which page of `count` courses to show: a page number outside the list shows the nearest page.
export function pageOf(param: string | string[] | undefined, count: number, size = COURSES_PER_PAGE): Paging {
  const pages = Math.max(1, Math.ceil(count / size));
  const asked = Number.parseInt(one(param), 10);
  const page = Number.isFinite(asked) ? Math.min(Math.max(asked, 1), pages) : 1;
  return { page, pages, from: (page - 1) * size, to: Math.min(page * size, count) };
}

// The address of one page of the list, keeping the search and filters.
export function catalogueHref(f: Filters, page: number): string {
  const q = new URLSearchParams();
  if (f.q) q.set("q", f.q);
  if (f.school) q.set("school", f.school);
  if (f.fee) q.set("fee", f.fee);
  if (page > 1) q.set("page", String(page));
  const s = q.toString();
  return `/catalogue${s ? `?${s}` : ""}#courses`;
}

// The page numbers to offer: all of them when there are few, otherwise the first, the last and those
// around the current page, with null where numbers are left out.
export function pageNumbers(page: number, pages: number): (number | null)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const keep = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  const out: (number | null)[] = [];
  let last = 0;
  for (const n of [...keep].sort((a, b) => a - b)) {
    if (n - last > 1) out.push(null);
    out.push(n);
    last = n;
  }
  return out;
}
