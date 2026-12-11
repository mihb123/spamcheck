export const CATEGORIES = ["scam", "loan", "ads", "insurance", "real_estate", "debt", "survey", "safe", "other"] as const;

export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_SLUGS: Record<Category, string> = {
  scam: "lua-dao",
  loan: "vay-tien",
  ads: "quang-cao",
  insurance: "bao-hiem",
  real_estate: "bat-dong-san",
  debt: "doi-no",
  survey: "khao-sat",
  safe: "an-toan",
  other: "khac",
};

export const CATEGORY_WEIGHTS: Record<Category, number> = {
  scam: 1,
  debt: 0.8,
  loan: 0.7,
  real_estate: 0.5,
  insurance: 0.5,
  ads: 0.5,
  other: 0.5,
  survey: 0.4,
  safe: 0,
};

export function isCategory(v: unknown): v is Category {
  return typeof v === "string" && (CATEGORIES as readonly string[]).includes(v);
}

export function categoryFromSlug(slug: string): Category | null {
  return CATEGORIES.find((c) => CATEGORY_SLUGS[c] === slug) ?? null;
}

export type RiskLevel = "none" | "low" | "medium" | "high";

export function riskLevel(score: number, comments: number): RiskLevel {
  if (comments === 0) return "none";
  if (score >= 70) return "high";
  if (score >= 40) return "medium";
  return "low";
}

export function parseCategoryCounts(json: string | null | undefined): Partial<Record<Category, number>> {
  try {
    const v = JSON.parse(json || "{}") as Record<string, unknown>;
    const out: Partial<Record<Category, number>> = {};
    for (const [k, n] of Object.entries(v)) if (isCategory(k) && typeof n === "number" && n > 0) out[k] = n;
    return out;
  } catch {
    return {};
  }
}

export function sortedCategories(counts: Partial<Record<Category, number>>): [Category, number][] {
  return (Object.entries(counts) as [Category, number][]).toSorted(
    (a, b) => b[1] - a[1] || CATEGORY_WEIGHTS[b[0]] - CATEGORY_WEIGHTS[a[0]],
  );
}
