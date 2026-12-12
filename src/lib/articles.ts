import { env } from "cloudflare:workers";
import { categoryInput, listCategories } from "@/lib/article-categories";
import { imagesMeta, linkImages } from "@/lib/article-images";
import { safeEqual, sha256Hex } from "@/lib/auth/crypto";
import { articleSlug } from "@/lib/categories";
import { db } from "@/lib/db";
import { purgeEdgeCache } from "@/lib/edge-cache";
import { ApiError, invalid } from "@/lib/http";
import { phoneFromE164 } from "@/lib/phone";

export const ARTICLE_STATUSES = ["review", "revising", "published", "rejected"] as const;
export type ArticleStatus = (typeof ARTICLE_STATUSES)[number];
export const ARTICLE_FILTERS = ["active", ...ARTICLE_STATUSES, "all"] as const;
export type ArticleFilter = (typeof ARTICLE_FILTERS)[number];
export type ArticleLocale = "vi" | "en";
export type Source = { title: string; url: string };

export type ArticleRow = {
  id: number;
  slug: string;
  locale: ArticleLocale;
  parent_id: number | null;
  title: string;
  description: string;
  content_md: string;
  sources: string;
  topic: string;
  status: ArticleStatus;
  revision: number;
  session_day: string | null;
  published_at: number | null;
  cover_image_id: number | null;
  category_id: number | null;
  category_slug: string | null;
  category_vi: string | null;
  category_en: string | null;
  created_at: number;
  updated_at: number;
};

export type Article = Omit<ArticleRow, "sources"> & { sources: Source[] };

type Bind = string | number | null;

const WITH_CATEGORY = `SELECT a.*, c.slug AS category_slug, c.name_vi AS category_vi, c.name_en AS category_en
  FROM articles a LEFT JOIN article_categories c ON c.id = a.category_id`;
const LIMITS = { title: [10, 120], description: [0, 300], content: [200, 60000] } as const;

function toArticle(r: ArticleRow): Article {
  let sources: Source[] = [];
  try {
    sources = JSON.parse(r.sources) as Source[];
  } catch {
    sources = [];
  }
  return { ...r, sources };
}

function text(body: Record<string, unknown>, key: string, [min, max]: readonly [number, number], field = key): string {
  const v = typeof body[key] === "string" ? (body[key] as string).trim() : "";
  if ([...v].length < min || [...v].length > max) throw invalid(field, `${key} must be ${min}-${max} characters`);
  return v;
}

function sourcesInput(v: unknown): Source[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > 30) throw invalid("sources", "sources must be an array of at most 30 items");
  return v.map((s) => {
    const o = (s ?? {}) as Record<string, unknown>;
    const url = typeof o.url === "string" ? o.url.trim() : "";
    const title = typeof o.title === "string" ? o.title.trim().slice(0, 200) : "";
    if (!/^https?:\/\/\S{3,2000}$/.test(url)) throw invalid("sources", "each source needs an http(s) url");
    return { title: title || url, url };
  });
}

export type ArticleInput = { title: string; description: string; content_md: string; sources?: Source[] };

export function articleInput(body: Record<string, unknown>, withSources = true): ArticleInput {
  return {
    title: text(body, "title", LIMITS.title),
    description: text(body, "description", LIMITS.description),
    content_md: text(body, "content_md", LIMITS.content, "content"),
    ...(withSources && body.sources !== undefined ? { sources: sourcesInput(body.sources) } : {}),
  };
}

async function coverInput(body: Record<string, unknown>, fallback: number | null): Promise<number | null> {
  if (body.cover_image_id === undefined) return fallback;
  if (body.cover_image_id === null) return null;
  const id = Number(body.cover_image_id);
  if (!Number.isInteger(id) || !(await imagesMeta([id])).has(id)) throw invalid("cover", "cover_image_id does not exist");
  return id;
}

export async function authenticateWriter(req: Request): Promise<void> {
  const expected = (env as unknown as { WRITER_TOKEN?: string }).WRITER_TOKEN?.trim();
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!expected || !got || !safeEqual(await sha256Hex(got), await sha256Hex(expected))) {
    throw new ApiError(401, "unauthorized", "Invalid writer token");
  }
}

async function uniqueSlug(title: string, locale: ArticleLocale, selfId = 0): Promise<string> {
  const root = articleSlug(title);
  for (let i = 1; i < 50; i++) {
    const slug = i === 1 ? root : `${root}-${i}`;
    const hit = await db()
      .prepare(
        `SELECT 1 FROM articles WHERE locale = ?1 AND slug = ?2 AND id <> ?3
         UNION ALL SELECT 1 FROM article_slug_redirects WHERE locale = ?1 AND slug = ?2 AND article_id <> ?3 LIMIT 1`,
      )
      .bind(locale, slug, selfId)
      .first();
    if (!hit) return slug;
  }
  throw new ApiError(409, "duplicate", "Slug already used");
}

function slugStatements(row: ArticleRow, slug: string) {
  if (slug === row.slug) return [];
  const stmts = [db().prepare("DELETE FROM article_slug_redirects WHERE locale = ? AND slug = ?").bind(row.locale, slug)];
  if (row.published_at) {
    stmts.push(db().prepare("INSERT INTO article_slug_redirects (locale, slug, article_id) VALUES (?, ?, ?)").bind(row.locale, row.slug, row.id));
  }
  return stmts;
}

function categoryStatement(row: ArticleRow, categoryId: number) {
  return db()
    .prepare("UPDATE articles SET category_id = ? WHERE id = ? OR parent_id = ? OR id = ?")
    .bind(categoryId, row.id, row.id, row.parent_id ?? -1);
}

function purgeArticle(row: ArticleRow, slug: string): void {
  if (!row.published_at) return;
  const prefix = row.locale === "en" ? "/en" : "";
  purgeEdgeCache([`${prefix}/bai-viet`, `${prefix}/bai-viet/${row.slug}`, `${prefix}/bai-viet/${slug}`]);
}

async function getRow(id: number): Promise<ArticleRow> {
  const row = await db().prepare(`${WITH_CATEGORY} WHERE a.id = ?`).bind(id).first<ArticleRow>();
  if (!row) throw new ApiError(404, "not_found", "Article not found");
  return row;
}

export async function createArticle(body: Record<string, unknown>): Promise<Article> {
  const input = articleInput(body);
  const locale: ArticleLocale = body.locale === "en" ? "en" : "vi";
  const parentId = typeof body.parent_id === "number" ? body.parent_id : null;
  const parent = parentId ? await getRow(parentId) : null;
  if (parent) {
    if (parent.locale !== "vi" || locale !== "en") throw invalid("parent", "parent must be a vi article and locale en");
    const existing = await db().prepare("SELECT id FROM articles WHERE parent_id = ?").bind(parentId).first<{ id: number }>();
    if (existing) return agentUpdateArticle(existing.id, body);
  }
  const topic = typeof body.topic === "string" ? body.topic.trim().slice(0, 200) : "";
  const day = typeof body.session_day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.session_day) ? body.session_day : null;
  const cover = await coverInput(body, null);
  const category = parent?.category_id ?? (await categoryInput(body, null));
  const slug = await uniqueSlug(input.title, locale);
  const row = await db()
    .prepare(
      `INSERT INTO articles (slug, locale, parent_id, title, description, content_md, sources, topic, session_day, cover_image_id, category_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
    )
    .bind(slug, locale, parentId, input.title, input.description, input.content_md, JSON.stringify(input.sources ?? []), topic, day, cover, category)
    .first<ArticleRow>();
  if (!row) throw new ApiError(500, "internal", "Insert failed");
  const stmts = [
    db()
      .prepare("INSERT INTO article_revisions (article_id, revision, title, description, content_md, author, note) VALUES (?, 1, ?, ?, ?, 'agent', ?)")
      .bind(row.id, row.title, row.description, row.content_md, typeof body.note === "string" ? body.note.slice(0, 1000) : ""),
  ];
  if (day && !parentId) stmts.push(db().prepare("UPDATE writer_sessions SET article_id = ?, status = 'done', updated_at = unixepoch() WHERE day = ?").bind(row.id, day));
  if (parentId) stmts.push(db().prepare("UPDATE agent_jobs SET status = 'done', updated_at = unixepoch() WHERE article_id = ? AND kind = 'translate' AND status IN ('pending', 'running')").bind(parentId));
  await db().batch(stmts);
  await linkImages(row.id, row.content_md, cover);
  return toArticle(await getRow(row.id));
}

export async function agentUpdateArticle(id: number, body: Record<string, unknown>): Promise<Article> {
  const row = await getRow(id);
  const input = articleInput(body);
  const revision = row.revision + 1;
  const sources = input.sources ? JSON.stringify(input.sources) : row.sources;
  const nextStatus: ArticleStatus = row.status === "published" ? "published" : "review";
  const jobId = typeof body.job_id === "number" ? body.job_id : null;
  const cover = await coverInput(body, row.cover_image_id);
  const category = await categoryInput(body, row.category_id);
  const slug = input.title === row.title ? row.slug : await uniqueSlug(input.title, row.locale, id);
  await db().batch([
    ...slugStatements(row, slug),
    categoryStatement(row, category),
    db()
      .prepare(
        `UPDATE articles SET slug = ?, title = ?, description = ?, content_md = ?, sources = ?, revision = ?, status = ?, cover_image_id = ?, updated_at = unixepoch() WHERE id = ?`,
      )
      .bind(slug, input.title, input.description, input.content_md, sources, revision, nextStatus, cover, id),
    db()
      .prepare("INSERT INTO article_revisions (article_id, revision, title, description, content_md, author, note) VALUES (?, ?, ?, ?, ?, 'agent', ?)")
      .bind(id, revision, input.title, input.description, input.content_md, typeof body.note === "string" ? body.note.slice(0, 1000) : ""),
    db().prepare("UPDATE article_comments SET status = 'resolved' WHERE article_id = ? AND status = 'sent'").bind(id),
    jobId
      ? db().prepare("UPDATE agent_jobs SET status = 'done', updated_at = unixepoch() WHERE id = ?").bind(jobId)
      : db().prepare("UPDATE agent_jobs SET status = 'done', updated_at = unixepoch() WHERE article_id = ? AND kind = 'revise' AND status IN ('pending', 'running')").bind(id),
  ]);
  await linkImages(id, input.content_md, cover);
  purgeArticle(row, slug);
  return toArticle(await getRow(id));
}

export async function adminEditArticle(id: number, body: Record<string, unknown>, userId: number): Promise<Article> {
  const row = await getRow(id);
  const input = articleInput(body, false);
  const category = await categoryInput(body, row.category_id);
  if (input.title === row.title && input.description === row.description && input.content_md === row.content_md) {
    if (category === row.category_id) return toArticle(row);
    await categoryStatement(row, category).run();
    purgeArticle(row, row.slug);
    return toArticle(await getRow(id));
  }
  const revision = row.revision + 1;
  const slug = input.title === row.title ? row.slug : await uniqueSlug(input.title, row.locale, id);
  await db().batch([
    ...slugStatements(row, slug),
    categoryStatement(row, category),
    db()
      .prepare("UPDATE articles SET slug = ?, title = ?, description = ?, content_md = ?, revision = ?, updated_at = unixepoch() WHERE id = ?")
      .bind(slug, input.title, input.description, input.content_md, revision, id),
    db()
      .prepare(
        "INSERT INTO article_revisions (article_id, revision, title, description, content_md, author, author_id, note) VALUES (?, ?, ?, ?, ?, 'admin', ?, '')",
      )
      .bind(id, revision, input.title, input.description, input.content_md, userId),
  ]);
  await linkImages(id, input.content_md, row.cover_image_id);
  purgeArticle(row, slug);
  return toArticle(await getRow(id));
}

export async function addComment(id: number, body: Record<string, unknown>, userId: number) {
  const row = await getRow(id);
  const content = typeof body.body === "string" ? body.body.trim() : "";
  if (content.length < 2 || content.length > 4000) throw invalid("body", "Comment must be 2-4000 characters");
  const quote = typeof body.quote === "string" && body.quote.trim() ? body.quote.trim().slice(0, 2000) : null;
  return db()
    .prepare("INSERT INTO article_comments (article_id, revision, quote, body, author_id) VALUES (?, ?, ?, ?, ?) RETURNING *")
    .bind(id, row.revision, quote, content, userId)
    .first();
}

export async function deleteComment(id: number, commentId: number): Promise<void> {
  const res = await db().prepare("DELETE FROM article_comments WHERE id = ? AND article_id = ? AND status = 'open'").bind(commentId, id).run();
  if (!res.meta.changes) throw new ApiError(404, "not_found", "Comment not found");
}

type Job = { id: number; kind: "revise" | "translate"; article_id: number; payload: string; status: string; created_at: number };

async function pushJob(job: Job): Promise<boolean> {
  const e = env as unknown as { WRITER_AGENT_URL?: string; WRITER_TOKEN?: string };
  const url = e.WRITER_AGENT_URL?.trim();
  if (!url || !e.WRITER_TOKEN) return false;
  try {
    const res = await fetch(`${url.replace(/\/+$/, "")}/jobs`, {
      method: "POST",
      headers: { authorization: `Bearer ${e.WRITER_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ id: job.id, kind: job.kind, article_id: job.article_id }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function createJob(kind: Job["kind"], articleId: number, payload: unknown): Promise<{ job: Job; delivered: boolean }> {
  const job = await db()
    .prepare("INSERT INTO agent_jobs (kind, article_id, payload) VALUES (?, ?, ?) RETURNING id, kind, article_id, payload, status, created_at")
    .bind(kind, articleId, JSON.stringify(payload))
    .first<Job>();
  if (!job) throw new ApiError(500, "internal", "Insert failed");
  return { job, delivered: await pushJob(job) };
}

export async function sendToAgent(id: number) {
  const row = await getRow(id);
  if (row.status === "rejected") throw new ApiError(409, "invalid_status", "Article is rejected");
  const busy = await db().prepare("SELECT 1 FROM agent_jobs WHERE article_id = ? AND status IN ('pending', 'running')").bind(id).first();
  if (busy) throw new ApiError(409, "job_pending", "Agent is already working on this article");
  const { results: comments } = await db()
    .prepare("SELECT id, quote, body FROM article_comments WHERE article_id = ? AND status = 'open' ORDER BY id")
    .bind(id)
    .all<{ id: number; quote: string | null; body: string }>();
  if (!comments.length) throw new ApiError(409, "no_comments", "No open comments to send");
  await db().batch([
    db().prepare("UPDATE article_comments SET status = 'sent' WHERE article_id = ? AND status = 'open'").bind(id),
    db().prepare("UPDATE articles SET status = CASE WHEN status = 'published' THEN status ELSE 'revising' END, updated_at = unixepoch() WHERE id = ?").bind(id),
  ]);
  return createJob("revise", id, { revision: row.revision, session_day: row.session_day, comments });
}

export async function requestTranslation(id: number) {
  const row = await getRow(id);
  if (row.locale !== "vi") throw new ApiError(409, "invalid_status", "Only vi articles can be translated");
  const child = await db().prepare("SELECT 1 FROM articles WHERE parent_id = ?").bind(id).first();
  if (child) throw new ApiError(409, "duplicate", "Translation already exists");
  const busy = await db().prepare("SELECT 1 FROM agent_jobs WHERE article_id = ? AND kind = 'translate' AND status IN ('pending', 'running')").bind(id).first();
  if (busy) throw new ApiError(409, "job_pending", "Translation already requested");
  return createJob("translate", id, { session_day: row.session_day });
}

export async function setArticleStatus(id: number, status: "published" | "rejected", userId: number): Promise<Article> {
  const row = await getRow(id);
  if (status === "published" && row.status === "revising") throw new ApiError(409, "job_pending", "Agent is revising this article");
  if (status === "published" && !row.category_id) throw invalid("category", "Article needs a category before publishing");
  await db()
    .prepare(
      `UPDATE articles SET status = ?, published_at = CASE WHEN ? = 'published' THEN COALESCE(published_at, unixepoch()) ELSE published_at END,
         published_by = CASE WHEN ? = 'published' THEN ? ELSE published_by END, updated_at = unixepoch() WHERE id = ?`,
    )
    .bind(status, status, status, userId, id)
    .run();
  return toArticle(await getRow(id));
}

export async function autoPublishArticle(id: number): Promise<Article> {
  const row = await getRow(id);
  if (row.status !== "review") throw new ApiError(409, "invalid_status", `Article is ${row.status}`);
  if (!row.category_id) throw invalid("category", "Article needs a category before publishing");
  const [comments, edits, jobs] = await db().batch<{ n: number }>([
    db().prepare("SELECT COUNT(*) AS n FROM article_comments WHERE article_id = ?").bind(id),
    db().prepare("SELECT COUNT(*) AS n FROM article_revisions WHERE article_id = ? AND author = 'admin'").bind(id),
    db().prepare("SELECT COUNT(*) AS n FROM agent_jobs WHERE article_id = ? AND status IN ('pending', 'running')").bind(id),
  ]);
  if (comments.results[0]?.n || edits.results[0]?.n) throw new ApiError(409, "admin_reviewed", "Admin already commented on or edited this article");
  if (jobs.results[0]?.n) throw new ApiError(409, "job_pending", "Agent is working on this article");
  const res = await db()
    .prepare("UPDATE articles SET status = 'published', published_at = unixepoch(), published_by = NULL, updated_at = unixepoch() WHERE id = ? AND status = 'review'")
    .bind(id)
    .run();
  if (!res.meta.changes) throw new ApiError(409, "invalid_status", "Article status changed");
  return toArticle(await getRow(id));
}

export async function listArticles(opts: { filter: ArticleFilter; category: number; q: string; page: number; perPage: number }) {
  const where: string[] = [];
  const args: Bind[] = [];
  if (opts.filter === "active") where.push("a.status IN ('review', 'revising')");
  else if (opts.filter !== "all") {
    where.push("a.status = ?");
    args.push(opts.filter);
  }
  if (opts.category) {
    where.push("a.category_id = ?");
    args.push(opts.category);
  }
  if (opts.q) {
    where.push("(a.title LIKE ? ESCAPE '\\' OR a.topic LIKE ? ESCAPE '\\' OR a.slug LIKE ? ESCAPE '\\')");
    const like = `%${opts.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    args.push(like, like, like);
  }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const [rows, count] = await db().batch([
    db()
      .prepare(
        `SELECT a.id, a.slug, a.locale, a.parent_id, a.title, a.topic, a.status, a.revision, a.session_day, a.published_at, a.created_at, a.updated_at,
           a.category_id, c.name_vi AS category_vi, c.name_en AS category_en,
           (SELECT COUNT(*) FROM article_comments m WHERE m.article_id = a.id AND m.status = 'open') AS open_comments
         FROM articles a LEFT JOIN article_categories c ON c.id = a.category_id ${w} ORDER BY a.updated_at DESC LIMIT ? OFFSET ?`,
      )
      .bind(...args, opts.perPage, (opts.page - 1) * opts.perPage),
    db().prepare(`SELECT COUNT(*) AS n FROM articles a ${w}`).bind(...args),
  ]);
  return {
    items: rows.results,
    total: ((count.results[0] as { n: number } | undefined)?.n ?? 0) as number,
    page: opts.page,
    per_page: opts.perPage,
  };
}

export async function articleDetail(id: number) {
  const row = await getRow(id);
  const [revisions, comments, jobs, related] = await db().batch([
    db().prepare("SELECT revision, title, description, content_md, author, note, created_at FROM article_revisions WHERE article_id = ? ORDER BY revision DESC").bind(id),
    db()
      .prepare(
        "SELECT c.id, c.revision, c.quote, c.body, c.status, c.created_at, u.email AS author FROM article_comments c LEFT JOIN users u ON u.id = c.author_id WHERE c.article_id = ? ORDER BY c.id",
      )
      .bind(id),
    db().prepare("SELECT id, kind, status, error, created_at, updated_at FROM agent_jobs WHERE article_id = ? ORDER BY id DESC LIMIT 10").bind(id),
    db().prepare("SELECT id, locale, slug, status FROM articles WHERE parent_id = ? OR id = ?").bind(id, row.parent_id ?? -1),
  ]);
  return { article: toArticle(row), revisions: revisions.results, comments: comments.results, jobs: jobs.results, related: related.results };
}

export async function listJobs(status: string) {
  const { results } = await db()
    .prepare("SELECT j.*, a.session_day, a.locale FROM agent_jobs j JOIN articles a ON a.id = j.article_id WHERE j.status = ? ORDER BY j.id LIMIT 50")
    .bind(status === "running" ? "running" : "pending")
    .all<Job & { session_day: string | null }>();
  return results.map((j) => ({ ...j, payload: JSON.parse(j.payload) as unknown }));
}

export async function getJob(id: number) {
  const job = await db()
    .prepare("SELECT j.*, a.session_day FROM agent_jobs j JOIN articles a ON a.id = j.article_id WHERE j.id = ?")
    .bind(id)
    .first<Job & { session_day: string | null }>();
  if (!job) throw new ApiError(404, "not_found", "Job not found");
  return { ...job, payload: JSON.parse(job.payload) as unknown, article: toArticle(await getRow(job.article_id)) };
}

export async function setJobStatus(id: number, status: string, error: string | null) {
  if (!["running", "done", "failed", "pending"].includes(status)) throw invalid("status", "Invalid job status");
  const res = await db()
    .prepare("UPDATE agent_jobs SET status = ?, error = ?, updated_at = unixepoch() WHERE id = ? RETURNING article_id, kind")
    .bind(status, error?.slice(0, 2000) ?? null, id)
    .first<{ article_id: number; kind: string }>();
  if (!res) throw new ApiError(404, "not_found", "Job not found");
  if (status === "failed" && res.kind === "revise") {
    await db().batch([
      db().prepare("UPDATE articles SET status = 'review', updated_at = unixepoch() WHERE id = ? AND status = 'revising'").bind(res.article_id),
      db().prepare("UPDATE article_comments SET status = 'open' WHERE article_id = ? AND status = 'sent'").bind(res.article_id),
    ]);
  }
}

export type SessionInput = { session_id?: string; topics?: unknown; chosen?: number | null; status?: string };

export async function upsertSession(day: string, body: Record<string, unknown>) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw invalid("day", "Invalid day");
  const current = await db().prepare("SELECT * FROM writer_sessions WHERE day = ?").bind(day).first<Record<string, unknown>>();
  const sessionId = typeof body.session_id === "string" ? body.session_id : (current?.session_id as string | undefined);
  if (!sessionId || !/^[0-9a-f-]{36}$/i.test(sessionId)) throw invalid("session_id", "session_id must be a UUID");
  const topics = body.topics !== undefined ? JSON.stringify(body.topics) : ((current?.topics as string) ?? "[]");
  const chosen = typeof body.chosen === "number" ? body.chosen : ((current?.chosen as number | null) ?? null);
  const status = ["proposed", "writing", "done", "failed"].includes(body.status as string) ? (body.status as string) : ((current?.status as string) ?? "proposed");
  await db()
    .prepare(
      `INSERT INTO writer_sessions (day, session_id, topics, chosen, status) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (day) DO UPDATE SET session_id = excluded.session_id, topics = excluded.topics, chosen = excluded.chosen,
         status = excluded.status, updated_at = unixepoch()`,
    )
    .bind(day, sessionId, topics, chosen, status)
    .run();
  if (Array.isArray(body.used_topic_ids)) {
    const ids = body.used_topic_ids.filter((x): x is number => Number.isInteger(x)).slice(0, 20);
    if (ids.length) await db().prepare(`UPDATE writer_topics SET status = 'used' WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).run();
  }
  return getSession(day);
}

export async function getSession(day: string) {
  const row = await db().prepare("SELECT * FROM writer_sessions WHERE day = ?").bind(day).first<Record<string, unknown> & { topics: string }>();
  return row ? { ...row, topics: JSON.parse(row.topics) as unknown } : null;
}

export async function writerContext() {
  const since = Math.floor(Date.now() / 1000) - 7 * 86400;
  const articleCategories = await listCategories();
  const [topics, recent, categories, phones, totals] = await db().batch([
    db().prepare("SELECT id, title, note, created_at FROM writer_topics WHERE status = 'queued' ORDER BY id"),
    db().prepare("SELECT a.title, a.slug, a.topic, c.slug AS category, a.status, a.created_at FROM articles a LEFT JOIN article_categories c ON c.id = a.category_id WHERE a.locale = 'vi' ORDER BY a.id DESC LIMIT 30"),
    db()
      .prepare(
        `SELECT c.category, t.name_vi, COUNT(*) AS n FROM comments c LEFT JOIN call_types t ON t.key = c.category
         WHERE c.status = 'visible' AND c.created_at >= ? GROUP BY c.category ORDER BY n DESC LIMIT 10`,
      )
      .bind(since),
    db()
      .prepare(
        `SELECT p.e164, p.carrier, p.top_category, COUNT(*) AS n FROM comments c JOIN phones p ON p.id = c.phone_id
         WHERE c.status = 'visible' AND c.created_at >= ? AND p.status = 'active' GROUP BY p.id ORDER BY n DESC LIMIT 10`,
      )
      .bind(since),
    db().prepare("SELECT (SELECT COUNT(*) FROM phones WHERE status = 'active' AND comment_count > 0) AS phones, (SELECT COUNT(*) FROM comments WHERE status = 'visible') AS comments, (SELECT COUNT(*) FROM comments WHERE status = 'visible' AND created_at >= ?) AS comments_7d").bind(since),
  ]);
  return {
    queued_topics: topics.results,
    article_categories: articleCategories,
    recent_articles: recent.results,
    stats_7d: {
      totals: totals.results[0],
      categories: categories.results,
      phones: (phones.results as { e164: string; carrier: string | null; top_category: string | null; n: number }[]).map((p) => ({
        ...p,
        display: phoneFromE164(p.e164)?.display ?? p.e164,
        path: `/${phoneFromE164(p.e164)?.slug ?? p.e164}`,
      })),
    },
  };
}

export async function writerFeedback(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw invalid("day", "Invalid day");
  const from = Math.floor(Date.parse(`${day}T00:00:00+07:00`) / 1000);
  const to = from + 86400;
  const [comments, edits, decided] = await db().batch([
    db()
      .prepare(
        `SELECT a.id AS article_id, a.title, c.revision, c.quote, c.body, c.status FROM article_comments c JOIN articles a ON a.id = c.article_id
         WHERE c.created_at >= ? AND c.created_at < ? ORDER BY c.id`,
      )
      .bind(from, to),
    db()
      .prepare(
        `SELECT r.article_id, r.revision, r.title, r.description, r.content_md,
           p.title AS before_title, p.description AS before_description, p.content_md AS before_content
         FROM article_revisions r LEFT JOIN article_revisions p ON p.article_id = r.article_id AND p.revision = r.revision - 1
         WHERE r.author = 'admin' AND r.created_at >= ? AND r.created_at < ? ORDER BY r.article_id, r.revision`,
      )
      .bind(from, to),
    db()
      .prepare(
        `SELECT id, title, status, revision, topic FROM articles
         WHERE status IN ('published', 'rejected') AND NOT (status = 'published' AND published_by IS NULL) AND updated_at >= ? AND updated_at < ?`,
      )
      .bind(from, to),
  ]);
  return { day, comments: comments.results, admin_edits: edits.results, decisions: decided.results };
}

export async function listTopics() {
  const [topics, sessions] = await db().batch<Record<string, unknown>>([
    db().prepare("SELECT id, title, note, status, created_at FROM writer_topics ORDER BY status = 'used', id DESC LIMIT 100"),
    db().prepare("SELECT day, topics, chosen, status, article_id, updated_at FROM writer_sessions ORDER BY day DESC LIMIT 7"),
  ]);
  return {
    topics: topics.results,
    sessions: sessions.results.map((s) => ({ ...s, topics: JSON.parse(String(s.topics)) as unknown })),
  };
}

export async function addTopic(body: Record<string, unknown>, userId: number) {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (title.length < 5 || title.length > 200) throw invalid("title", "Topic must be 5-200 characters");
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 1000) : "";
  return db().prepare("INSERT INTO writer_topics (title, note, created_by) VALUES (?, ?, ?) RETURNING *").bind(title, note, userId).first();
}

export async function deleteTopic(id: number) {
  const res = await db().prepare("DELETE FROM writer_topics WHERE id = ?").bind(id).run();
  if (!res.meta.changes) throw new ApiError(404, "not_found", "Topic not found");
}

type PublishedRow = ArticleRow & { published_at: number };

export async function listPublished(locale: ArticleLocale, page: number, perPage = 20) {
  const [rows, count] = await db().batch([
    db()
      .prepare(`SELECT a.id, a.slug, a.title, a.description, a.published_at, a.updated_at, c.name_vi AS category_vi, c.name_en AS category_en
         FROM articles a LEFT JOIN article_categories c ON c.id = a.category_id
         WHERE a.locale = ? AND a.status = 'published' ORDER BY a.published_at DESC LIMIT ? OFFSET ?`)
      .bind(locale, perPage, (page - 1) * perPage),
    db().prepare("SELECT COUNT(*) AS n FROM articles WHERE locale = ? AND status = 'published'").bind(locale),
  ]);
  return {
    items: rows.results as Pick<PublishedRow, "id" | "slug" | "title" | "description" | "published_at" | "updated_at" | "category_vi" | "category_en">[],
    total: ((count.results[0] as { n: number } | undefined)?.n ?? 0) as number,
  };
}

export async function getPublished(locale: ArticleLocale, slug: string) {
  const row = await db().prepare(`${WITH_CATEGORY} WHERE a.locale = ? AND a.slug = ? AND a.status = 'published'`).bind(locale, slug).first<ArticleRow>();
  if (!row) return null;
  const pair = await db()
    .prepare("SELECT locale, slug FROM articles WHERE status = 'published' AND id <> ? AND (parent_id = ? OR id = ?)")
    .bind(row.id, row.id, row.parent_id ?? -1)
    .first<{ locale: ArticleLocale; slug: string }>();
  return { article: toArticle(row), alternate: pair };
}

export async function movedSlug(locale: ArticleLocale, slug: string): Promise<string | null> {
  const row = await db()
    .prepare(
      `SELECT a.slug FROM article_slug_redirects r JOIN articles a ON a.id = r.article_id
       WHERE r.locale = ?1 AND r.slug = ?2 AND a.status = 'published'
       UNION ALL SELECT b.slug FROM articles a JOIN articles b ON b.parent_id = a.id OR b.id = a.parent_id
       WHERE a.locale <> ?1 AND a.slug = ?2 AND b.locale = ?1 AND b.status = 'published' LIMIT 1`,
    )
    .bind(locale, slug)
    .first<{ slug: string }>();
  return row && row.slug !== slug ? row.slug : null;
}

export async function sitemapArticles() {
  const { results } = await db()
    .prepare(
      `SELECT a.slug, a.locale, a.updated_at, b.locale AS alt_locale, b.slug AS alt_slug FROM articles a
       LEFT JOIN articles b ON b.status = 'published' AND b.id <> a.id AND (b.parent_id = a.id OR b.id = a.parent_id)
       WHERE a.status = 'published' ORDER BY a.published_at DESC LIMIT 20000`,
    )
    .all<{ slug: string; locale: ArticleLocale; updated_at: number; alt_locale: ArticleLocale | null; alt_slug: string | null }>();
  return results;
}
