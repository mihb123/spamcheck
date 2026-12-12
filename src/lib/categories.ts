export type CallGroup = { id: number; name_vi: string; name_en: string; sort_order: number };

export type CallType = {
  key: string;
  slug: string;
  group_id: number;
  name_vi: string;
  name_en: string;
  weight: number;
  needs_detail: boolean;
  active: boolean;
  sort_order: number;
};

export type CallCatalog = { groups: CallGroup[]; types: CallType[] };

export type FormGroup = { id: number; name: string; types: { key: string; name: string; needs_detail: boolean }[] };

export const DETAIL_MIN = 2;
export const DETAIL_MAX = 80;
const DEFAULT_WEIGHT = 0.5;

export function localName(x: { name_vi: string; name_en: string }, locale: string): string {
  return locale === "en" ? x.name_en : x.name_vi;
}

export function typeIndex(catalog: CallCatalog): Map<string, CallType> {
  return new Map(catalog.types.map((t) => [t.key, t]));
}

export function typeName(index: Map<string, CallType>, key: string, locale: string): string {
  const t = index.get(key);
  return t ? localName(t, locale) : key;
}

export function isSafe(index: Map<string, CallType>, key: string): boolean {
  return index.get(key)?.weight === 0;
}

export function typeWeight(index: Map<string, CallType>, key: string): number {
  return index.get(key)?.weight ?? DEFAULT_WEIGHT;
}

export function formGroups(catalog: CallCatalog, locale: string): FormGroup[] {
  return catalog.groups
    .map((g) => ({
      id: g.id,
      name: localName(g, locale),
      types: catalog.types
        .filter((t) => t.active && t.group_id === g.id)
        .map((t) => ({ key: t.key, name: localName(t, locale), needs_detail: t.needs_detail })),
    }))
    .filter((g) => g.types.length > 0);
}

export function categoryLabel(name: string, detail: string | null | undefined): string {
  return detail ? `${name}: ${detail}` : name;
}

export type RiskLevel = "none" | "low" | "medium" | "high";

export function riskLevel(score: number, comments: number): RiskLevel {
  if (comments === 0) return "none";
  if (score >= 70) return "high";
  if (score >= 40) return "medium";
  return "low";
}

export function parseCategoryCounts(json: string | null | undefined): Record<string, number> {
  try {
    const v = JSON.parse(json || "{}") as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const [k, n] of Object.entries(v)) if (typeof n === "number" && n > 0) out[k] = n;
    return out;
  } catch {
    return {};
  }
}

export function sortedCategories(counts: Record<string, number>, index: Map<string, CallType>): [string, number][] {
  return Object.entries(counts).toSorted((a, b) => b[1] - a[1] || typeWeight(index, b[0]) - typeWeight(index, a[0]));
}

export function slugify(text: string, max = 40): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/, "");
}

export function articleSlug(title: string): string {
  return slugify(title, 80) || "bai-viet";
}
