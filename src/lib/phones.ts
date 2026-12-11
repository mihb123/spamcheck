import { db } from "@/lib/db";

export type PhoneRow = {
  id: number;
  e164: string;
  country: string;
  national: string;
  carrier: string | null;
  status: "active" | "locked" | "takedown";
  comment_count: number;
  report_count: number;
  risk_score: number;
  top_category: string | null;
  category_counts: string;
  first_reported_at: number | null;
  last_reported_at: number | null;
  updated_at: number;
};

export type CommentRow = {
  id: number;
  username: string;
  category: string;
  category_detail: string | null;
  content: string;
  helpful_count: number;
  unhelpful_count: number;
  created_at: number;
  is_anonymous: number;
  avatar_url: string | null;
};

export type CommentSort = "helpful" | "new";

export type Paged<T> = { items: T[]; page: number; hasNext: boolean };

export const COMMENTS_PER_PAGE = 20;
export const PHONES_PER_PAGE = 30;
export const SITEMAP_CHUNK = 20000;

const PHONE_COLUMNS = `id, e164, country, national, carrier, status, comment_count, report_count, risk_score, top_category,
  category_counts, first_reported_at, last_reported_at, updated_at`;

export async function getPhoneRow(e164: string): Promise<PhoneRow | null> {
  return db().prepare(`SELECT ${PHONE_COLUMNS} FROM phones WHERE e164 = ?`).bind(e164).first<PhoneRow>();
}

export async function getPhoneStatus(e164: string): Promise<PhoneRow["status"] | null> {
  const row = await db().prepare("SELECT status FROM phones WHERE e164 = ?").bind(e164).first<{ status: PhoneRow["status"] }>();
  return row?.status ?? null;
}

export async function listComments(phoneId: number, sort: CommentSort, page: number): Promise<Paged<CommentRow>> {
  const order = sort === "new" ? "created_at DESC, id DESC" : "helpful_count DESC, created_at DESC, id DESC";
  const { results } = await db()
    .prepare(
      `SELECT id, username, category, category_detail, content, helpful_count, unhelpful_count, created_at, is_anonymous,
         (SELECT u.avatar_url FROM users u WHERE u.id = comments.user_id AND comments.is_anonymous = 0) AS avatar_url FROM comments
       WHERE phone_id = ? AND status = 'visible' ORDER BY ${order} LIMIT ? OFFSET ?`,
    )
    .bind(phoneId, COMMENTS_PER_PAGE + 1, (page - 1) * COMMENTS_PER_PAGE)
    .all<CommentRow>();
  return { items: results.slice(0, COMMENTS_PER_PAGE), page, hasNext: results.length > COMMENTS_PER_PAGE };
}

export type PhoneFilter =
  | { kind: "latest" }
  | { kind: "most" }
  | { kind: "category"; category: string }
  | { kind: "prefix"; prefix: string };

export async function listPhones(filter: PhoneFilter, page: number, perPage = PHONES_PER_PAGE): Promise<Paged<PhoneRow>> {
  let where = "status = 'active' AND comment_count > 0";
  let order = "last_reported_at DESC, id DESC";
  const args: (string | number)[] = [];
  if (filter.kind === "most") order = "report_count DESC, last_reported_at DESC";
  if (filter.kind === "category") {
    where += " AND top_category = ?";
    args.push(filter.category);
  }
  if (filter.kind === "prefix") {
    where += " AND country = 'VN' AND national >= ? AND national < ?";
    args.push(filter.prefix, `${filter.prefix}:`);
  }
  const { results } = await db()
    .prepare(`SELECT ${PHONE_COLUMNS} FROM phones WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`)
    .bind(...args, perPage + 1, (page - 1) * perPage)
    .all<PhoneRow>();
  return { items: results.slice(0, perPage), page, hasNext: results.length > perPage };
}

export async function categoryPhoneCounts(): Promise<Map<string, number>> {
  const { results } = await db()
    .prepare(
      "SELECT top_category AS k, COUNT(*) AS n FROM phones WHERE status = 'active' AND comment_count > 0 AND top_category IS NOT NULL GROUP BY top_category",
    )
    .all<{ k: string; n: number }>();
  return new Map(results.map((r) => [r.k, r.n]));
}

export async function prefixPhoneCounts(): Promise<{ prefix: string; count: number }[]> {
  const { results } = await db()
    .prepare(
      "SELECT substr(national, 1, 4) AS prefix, COUNT(*) AS count FROM phones WHERE status = 'active' AND comment_count > 0 AND country = 'VN' AND national LIKE '0%' GROUP BY prefix ORDER BY prefix",
    )
    .all<{ prefix: string; count: number }>();
  return results;
}

export async function sitemapChunkCount(): Promise<number> {
  const row = await db().prepare("SELECT MAX(id) AS max_id FROM phones").first<{ max_id: number | null }>();
  return Math.max(1, Math.ceil((row?.max_id ?? 0) / SITEMAP_CHUNK));
}

export async function sitemapPhones(chunk: number): Promise<{ e164: string; updated_at: number }[]> {
  const { results } = await db()
    .prepare(
      `SELECT e164, updated_at FROM phones WHERE id > ? AND id <= ? AND status = 'active' AND comment_count > 0 ORDER BY id`,
    )
    .bind((chunk - 1) * SITEMAP_CHUNK, chunk * SITEMAP_CHUNK)
    .all<{ e164: string; updated_at: number }>();
  return results;
}

export function parsePage(v: string | string[] | undefined): number | null {
  if (v === undefined) return 1;
  if (typeof v !== "string" || !/^[1-9]\d{0,3}$/.test(v)) return null;
  return Number(v);
}
