import { slugify } from "@/lib/categories";
import { db } from "@/lib/db";
import { ApiError, invalid } from "@/lib/http";

export type ArticleCategory = { id: number; slug: string; name_vi: string; name_en: string };

function nameInput(v: unknown): string {
  const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  if ([...s].length < 2 || [...s].length > 40 || !slugify(s, 60)) throw invalid("name", "Category names must be 2-40 characters");
  return s;
}

async function assertFree(slug: string, selfId = 0): Promise<void> {
  const hit = await db().prepare("SELECT 1 FROM article_categories WHERE slug = ? AND id <> ?").bind(slug, selfId).first();
  if (hit) throw new ApiError(409, "duplicate_category", "Category already exists");
}

export async function listCategories() {
  const { results } = await db()
    .prepare(
      `SELECT c.id, c.slug, c.name_vi, c.name_en, (SELECT COUNT(*) FROM articles a WHERE a.category_id = c.id) AS article_count
       FROM article_categories c ORDER BY c.id`,
    )
    .all<ArticleCategory & { article_count: number }>();
  return results;
}

export async function createCategory(body: Record<string, unknown>): Promise<ArticleCategory> {
  const vi = nameInput(body.name_vi);
  const en = nameInput(body.name_en);
  const slug = slugify(vi, 60);
  await assertFree(slug);
  const row = await db()
    .prepare("INSERT INTO article_categories (slug, name_vi, name_en) VALUES (?, ?, ?) RETURNING id, slug, name_vi, name_en")
    .bind(slug, vi, en)
    .first<ArticleCategory>();
  if (!row) throw new ApiError(500, "internal", "Insert failed");
  return row;
}

export async function updateCategory(id: number, body: Record<string, unknown>): Promise<ArticleCategory> {
  const vi = nameInput(body.name_vi);
  const en = nameInput(body.name_en);
  const slug = slugify(vi, 60);
  await assertFree(slug, id);
  const row = await db()
    .prepare("UPDATE article_categories SET slug = ?, name_vi = ?, name_en = ?, updated_at = unixepoch() WHERE id = ? RETURNING id, slug, name_vi, name_en")
    .bind(slug, vi, en, id)
    .first<ArticleCategory>();
  if (!row) throw new ApiError(404, "not_found", "Category not found");
  return row;
}

export async function deleteCategory(id: number): Promise<void> {
  const used = await db().prepare("SELECT 1 FROM articles WHERE category_id = ? LIMIT 1").bind(id).first();
  if (used) throw new ApiError(409, "category_not_empty", "Category still has articles");
  const res = await db().prepare("DELETE FROM article_categories WHERE id = ?").bind(id).run();
  if (!res.meta.changes) throw new ApiError(404, "not_found", "Category not found");
}

export async function categoryInput(body: Record<string, unknown>, fallback: number | null): Promise<number> {
  if (body.category_id !== undefined && body.category_id !== null) {
    const hit = await db().prepare("SELECT id FROM article_categories WHERE id = ?").bind(Number(body.category_id) || 0).first<{ id: number }>();
    if (!hit) throw invalid("category", "category_id does not exist");
    return hit.id;
  }
  const raw = typeof body.category === "string" ? body.category.trim() : "";
  if (!raw && fallback) return fallback;
  const [vi, en] = raw.split("|").map((s) => s.trim());
  const slug = slugify(vi, 60);
  const hit = slug ? await db().prepare("SELECT id FROM article_categories WHERE slug = ?").bind(slug).first<{ id: number }>() : null;
  if (hit) return hit.id;
  if (vi && en) return (await createCategory({ name_vi: vi, name_en: en })).id;
  const known = (await listCategories()).map((c) => c.slug).join(", ");
  throw invalid("category", `category is required: one of ${known}; or "Tên nhóm | English name" to create a new one`);
}
