import { revalidatePath } from "next/cache";
import type { CallCatalog, CallGroup, CallType } from "@/lib/categories";
import { db } from "@/lib/db";
import { purgeEdgeCache } from "@/lib/edge-cache";
import { ApiError } from "@/lib/http";

const TTL_MS = 60_000;
let cached: { at: number; value: Promise<CallCatalog> } | null = null;

type TypeRow = Omit<CallType, "needs_detail" | "active"> & { needs_detail: number; active: number };

async function load(): Promise<CallCatalog> {
  const [groups, types] = await db().batch([
    db().prepare("SELECT id, name_vi, name_en, sort_order FROM call_groups ORDER BY sort_order, id"),
    db().prepare(
      "SELECT key, slug, group_id, name_vi, name_en, weight, needs_detail, active, sort_order FROM call_types ORDER BY sort_order, key",
    ),
  ]);
  return {
    groups: (groups?.results ?? []) as CallGroup[],
    types: ((types?.results ?? []) as TypeRow[]).map((t) => ({ ...t, needs_detail: t.needs_detail === 1, active: t.active === 1 })),
  };
}

export function getCatalog(fresh = false): Promise<CallCatalog> {
  if (!fresh && cached && Date.now() - cached.at < TTL_MS) return cached.value;
  const value = load();
  cached = { at: Date.now(), value };
  value.catch(() => {
    if (cached?.value === value) cached = null;
  });
  return value;
}

function invalidate(): void {
  cached = null;
  for (const p of ["/", "/vi", "/en"]) {
    try {
      revalidatePath(p);
    } catch {}
  }
  purgeEdgeCache(["/", "/en", "/loai", "/en/loai"]);
}

export type CatalogError =
  | "invalid_name"
  | "invalid_slug"
  | "invalid_weight"
  | "invalid_sort_order"
  | "invalid_group"
  | "duplicate"
  | "group_not_empty"
  | "not_found";

export type CatalogResult<T> = { ok: true; value: T } | { ok: false; error: CatalogError };

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function name(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  return s.length >= 2 && s.length <= 40 ? s : null;
}

function sortOrder(v: unknown): number | null {
  if (v === undefined || v === null || v === "") return 0;
  const n = Number(v);
  return Number.isInteger(n) && n >= -9999 && n <= 9999 ? n : null;
}

export type GroupInput = { name_vi: unknown; name_en: unknown; sort_order: unknown };

function groupFields(input: GroupInput): CatalogResult<{ name_vi: string; name_en: string; sort_order: number }> {
  const vi = name(input.name_vi);
  const en = name(input.name_en);
  if (!vi || !en) return { ok: false, error: "invalid_name" };
  const so = sortOrder(input.sort_order);
  if (so === null) return { ok: false, error: "invalid_sort_order" };
  return { ok: true, value: { name_vi: vi, name_en: en, sort_order: so } };
}

export async function createGroup(input: GroupInput): Promise<CatalogResult<{ id: number }>> {
  const f = groupFields(input);
  if (!f.ok) return f;
  const row = await db()
    .prepare("INSERT INTO call_groups (name_vi, name_en, sort_order) VALUES (?, ?, ?) RETURNING id")
    .bind(f.value.name_vi, f.value.name_en, f.value.sort_order)
    .first<{ id: number }>();
  invalidate();
  return { ok: true, value: { id: row?.id ?? 0 } };
}

export async function updateGroup(id: number, input: GroupInput): Promise<CatalogResult<{ id: number }>> {
  const f = groupFields(input);
  if (!f.ok) return f;
  const res = await db()
    .prepare("UPDATE call_groups SET name_vi = ?, name_en = ?, sort_order = ?, updated_at = unixepoch() WHERE id = ?")
    .bind(f.value.name_vi, f.value.name_en, f.value.sort_order, id)
    .run();
  if (!res.meta.changes) return { ok: false, error: "not_found" };
  invalidate();
  return { ok: true, value: { id } };
}

export async function deleteGroup(id: number): Promise<CatalogResult<{ id: number }>> {
  const used = await db().prepare("SELECT 1 FROM call_types WHERE group_id = ? LIMIT 1").bind(id).first();
  if (used) return { ok: false, error: "group_not_empty" };
  const res = await db().prepare("DELETE FROM call_groups WHERE id = ?").bind(id).run();
  if (!res.meta.changes) return { ok: false, error: "not_found" };
  invalidate();
  return { ok: true, value: { id } };
}

export type TypeInput = {
  slug?: unknown;
  group_id: unknown;
  name_vi: unknown;
  name_en: unknown;
  weight: unknown;
  needs_detail: unknown;
  active: unknown;
  sort_order: unknown;
};

type TypeFields = { group_id: number; name_vi: string; name_en: string; weight: number; needs_detail: number; active: number; sort_order: number };

async function typeFields(input: TypeInput): Promise<CatalogResult<TypeFields>> {
  const vi = name(input.name_vi);
  const en = name(input.name_en);
  if (!vi || !en) return { ok: false, error: "invalid_name" };
  const weight = typeof input.weight === "number" ? input.weight : Number(input.weight);
  if (input.weight === "" || !Number.isFinite(weight) || weight < 0 || weight > 1) return { ok: false, error: "invalid_weight" };
  const so = sortOrder(input.sort_order);
  if (so === null) return { ok: false, error: "invalid_sort_order" };
  const groupId = Number(input.group_id);
  const group = Number.isInteger(groupId)
    ? await db().prepare("SELECT id FROM call_groups WHERE id = ?").bind(groupId).first<{ id: number }>()
    : null;
  if (!group) return { ok: false, error: "invalid_group" };
  return {
    ok: true,
    value: {
      group_id: group.id,
      name_vi: vi,
      name_en: en,
      weight: Math.round(weight * 100) / 100,
      needs_detail: input.needs_detail === true ? 1 : 0,
      active: input.active === false ? 0 : 1,
      sort_order: so,
    },
  };
}

export async function createType(input: TypeInput): Promise<CatalogResult<{ key: string }>> {
  const slug = typeof input.slug === "string" ? input.slug.trim() : "";
  if (!SLUG.test(slug) || slug.length > 40) return { ok: false, error: "invalid_slug" };
  const f = await typeFields(input);
  if (!f.ok) return f;
  const key = slug.replace(/-/g, "_");
  const v = f.value;
  const row = await db()
    .prepare(
      `INSERT INTO call_types (key, slug, group_id, name_vi, name_en, weight, needs_detail, active, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING key`,
    )
    .bind(key, slug, v.group_id, v.name_vi, v.name_en, v.weight, v.needs_detail, v.active, v.sort_order)
    .first<{ key: string }>();
  if (!row) return { ok: false, error: "duplicate" };
  invalidate();
  return { ok: true, value: { key } };
}

export async function updateType(key: string, input: TypeInput): Promise<CatalogResult<{ key: string }>> {
  const f = await typeFields(input);
  if (!f.ok) return f;
  const v = f.value;
  const res = await db()
    .prepare(
      `UPDATE call_types SET group_id = ?, name_vi = ?, name_en = ?, weight = ?, needs_detail = ?, active = ?, sort_order = ?,
         updated_at = unixepoch() WHERE key = ?`,
    )
    .bind(v.group_id, v.name_vi, v.name_en, v.weight, v.needs_detail, v.active, v.sort_order, key)
    .run();
  if (!res.meta.changes) return { ok: false, error: "not_found" };
  invalidate();
  return { ok: true, value: { key } };
}

const ERROR_MESSAGES: Record<CatalogError, [number, string]> = {
  invalid_name: [400, "name_vi and name_en must be 2-40 characters"],
  invalid_slug: [400, "slug must be lowercase letters, digits and dashes, at most 40 characters"],
  invalid_weight: [400, "weight must be between 0 and 1"],
  invalid_sort_order: [400, "sort_order must be an integer"],
  invalid_group: [400, "Unknown group"],
  duplicate: [409, "A call type with this slug already exists"],
  group_not_empty: [409, "Move or delete the call types in this group first"],
  not_found: [404, "Not found"],
};

export function catalogError(error: CatalogError): ApiError {
  const [status, message] = ERROR_MESSAGES[error];
  return new ApiError(status, error, message);
}
