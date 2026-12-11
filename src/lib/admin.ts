import { purgePhoneCache, refreshPhoneStats } from "@/lib/comments";
import { db } from "@/lib/db";
import { parsePhone, phoneFromE164 } from "@/lib/phone";

export const PER_PAGE_OPTIONS = [25, 50, 100] as const;

export const COMMENT_FILTERS = ["queue", "hidden_pending", "reported", "visible", "hidden", "deleted", "all"] as const;
export type CommentFilter = (typeof COMMENT_FILTERS)[number];
export const MODERATION_STATUSES = ["visible", "hidden", "deleted"] as const;
export type ModerationStatus = (typeof MODERATION_STATUSES)[number];

export const TAKEDOWN_FILTERS = ["pending", "pending_email", "approved", "rejected", "all"] as const;
export type TakedownFilter = (typeof TAKEDOWN_FILTERS)[number];

export const PHONE_FILTERS = ["blocked", "locked", "takedown", "active", "all"] as const;
export type PhoneFilter = (typeof PHONE_FILTERS)[number];
export const PHONE_STATUSES = ["active", "locked", "takedown"] as const;
export type PhoneStatus = (typeof PHONE_STATUSES)[number];

export type Page<T> = { items: T[]; total: number; page: number; per_page: number };

type Bind = string | number | null;

function phoneFields(e164: string) {
  const p = phoneFromE164(e164);
  return { phone_slug: p?.slug ?? e164, phone_display: p?.display ?? e164 };
}

function likeTerm(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

async function paged<T>(select: string, from: string, where: string[], order: string, args: Bind[], page: number, perPage: number) {
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const [rows, count] = await db().batch([
    db()
      .prepare(`SELECT ${select} FROM ${from} ${w} ORDER BY ${order} LIMIT ? OFFSET ?`)
      .bind(...args, perPage, (page - 1) * perPage),
    db().prepare(`SELECT COUNT(*) AS n FROM ${from} ${w}`).bind(...args),
  ]);
  return {
    rows: (rows?.results ?? []) as T[],
    total: ((count?.results[0] as { n: number } | undefined)?.n ?? 0) as number,
  };
}

export type AdminComment = {
  id: number;
  username: string;
  category: string;
  category_detail: string | null;
  category_name_vi: string | null;
  category_name_en: string | null;
  content: string;
  status: string;
  report_count: number;
  helpful_count: number;
  unhelpful_count: number;
  footprint: string;
  ip: string;
  user_agent: string;
  browser: string | null;
  browser_version: string | null;
  os: string | null;
  device_id: string | null;
  country: string | null;
  user_id: number | null;
  user_email: string | null;
  is_anonymous: number;
  api_key_id: number | null;
  created_at: number;
  moderated_at: number | null;
  moderated_by_email: string | null;
  e164: string;
  phone_status: string;
  same_footprint: number;
  same_ip: number;
  phone_slug: string;
  phone_display: string;
};

export type CommentQuery = { filter: CommentFilter; q: string; footprint: string; ip: string; page: number; perPage: number };

export async function listAdminComments(query: CommentQuery): Promise<Page<AdminComment>> {
  const where: string[] = [];
  const args: Bind[] = [];
  const { filter } = query;
  if (filter === "queue") where.push("(c.status = 'hidden_pending' OR (c.status = 'visible' AND c.report_count > 0))");
  else if (filter === "reported") where.push("c.report_count > 0");
  else if (filter !== "all") {
    where.push("c.status = ?");
    args.push(filter);
  }
  if (query.footprint) {
    where.push("c.footprint = ?");
    args.push(query.footprint);
  }
  if (query.ip) {
    where.push("c.ip = ?");
    args.push(query.ip);
  }
  if (query.q) {
    const phone = parsePhone(query.q);
    if (phone) {
      where.push("p.e164 = ?");
      args.push(phone.e164);
    } else {
      where.push("(c.content LIKE ? ESCAPE '\\' OR c.username LIKE ? ESCAPE '\\')");
      args.push(likeTerm(query.q), likeTerm(query.q));
    }
  }
  const order =
    filter === "queue"
      ? "(c.status = 'hidden_pending') DESC, c.report_count DESC, c.created_at DESC, c.id DESC"
      : filter === "reported"
        ? "c.report_count DESC, c.created_at DESC, c.id DESC"
        : "c.created_at DESC, c.id DESC";
  const { rows, total } = await paged<Omit<AdminComment, "phone_slug" | "phone_display">>(
    `c.id, c.username, c.category, c.category_detail, ct.name_vi AS category_name_vi, ct.name_en AS category_name_en, c.content, c.status, c.report_count, c.helpful_count, c.unhelpful_count, c.footprint,
     c.ip, c.user_agent, c.browser, c.browser_version, c.os, c.device_id, c.country, c.user_id, u.email AS user_email, c.is_anonymous,
     c.api_key_id, c.created_at, c.moderated_at, m.email AS moderated_by_email, p.e164, p.status AS phone_status,
     (SELECT COUNT(*) FROM comments x WHERE x.footprint = c.footprint) AS same_footprint,
     (SELECT COUNT(*) FROM comments x WHERE x.ip = c.ip) AS same_ip`,
    `comments c JOIN phones p ON p.id = c.phone_id LEFT JOIN users u ON u.id = c.user_id LEFT JOIN users m ON m.id = c.moderated_by
     LEFT JOIN call_types ct ON ct.key = c.category`,
    where,
    order,
    args,
    query.page,
    query.perPage,
  );
  return { items: rows.map((r) => ({ ...r, ...phoneFields(r.e164) })), total, page: query.page, per_page: query.perPage };
}

export type AdminReport = {
  id: number;
  reason: string | null;
  footprint: string;
  ip: string;
  user_agent: string;
  device_id: string | null;
  country: string | null;
  user_email: string | null;
  created_at: number;
};

export async function listCommentReports(commentId: number): Promise<AdminReport[]> {
  const { results } = await db()
    .prepare(
      `SELECT r.id, r.reason, r.footprint, r.ip, r.user_agent, r.device_id, r.country, u.email AS user_email, r.created_at
       FROM comment_reports r LEFT JOIN users u ON u.id = r.user_id WHERE r.comment_id = ? ORDER BY r.created_at DESC LIMIT 200`,
    )
    .bind(commentId)
    .all<AdminReport>();
  return results;
}

async function refreshPhones(phoneIds: number[]): Promise<void> {
  for (const id of new Set(phoneIds)) {
    await refreshPhoneStats(id);
    const row = await db().prepare("SELECT e164 FROM phones WHERE id = ?").bind(id).first<{ e164: string }>();
    const phone = row ? phoneFromE164(row.e164) : null;
    if (phone) purgePhoneCache(phone.slug);
  }
}

export async function moderateComments(ids: number[], status: ModerationStatus, adminId: number): Promise<number> {
  const placeholders = ids.map((_, i) => `?${i + 3}`).join(", ");
  const { results } = await db()
    .prepare(
      `UPDATE comments SET status = ?1, moderated_by = ?2, moderated_at = unixepoch(), updated_at = unixepoch(),
         report_count = CASE WHEN ?1 = 'visible' THEN 0 ELSE report_count END
       WHERE id IN (${placeholders}) RETURNING phone_id`,
    )
    .bind(status, adminId, ...ids)
    .all<{ phone_id: number }>();
  await refreshPhones(results.map((r) => r.phone_id));
  return results.length;
}

export type AdminTakedown = {
  id: number;
  e164: string;
  email: string;
  reason: string;
  status: string;
  email_verified_at: number | null;
  admin_note: string | null;
  reviewed_by_email: string | null;
  reviewed_at: number | null;
  ip: string;
  user_agent: string;
  device_id: string | null;
  country: string | null;
  created_at: number;
  phone_status: string | null;
  phone_comments: number | null;
  phone_slug: string;
  phone_display: string;
};

export type TakedownQuery = { filter: TakedownFilter; q: string; page: number; perPage: number };

export async function listTakedowns(query: TakedownQuery): Promise<Page<AdminTakedown>> {
  const where: string[] = [];
  const args: Bind[] = [];
  if (query.filter !== "all") {
    where.push("t.status = ?");
    args.push(query.filter);
  }
  if (query.q) {
    const phone = parsePhone(query.q);
    if (phone) {
      where.push("t.e164 = ?");
      args.push(phone.e164);
    } else {
      where.push("t.email LIKE ? ESCAPE '\\'");
      args.push(likeTerm(query.q));
    }
  }
  const { rows, total } = await paged<Omit<AdminTakedown, "phone_slug" | "phone_display">>(
    `t.id, t.e164, t.email, t.reason, t.status, t.email_verified_at, t.admin_note, r.email AS reviewed_by_email, t.reviewed_at,
     t.ip, t.user_agent, t.device_id, t.country, t.created_at, p.status AS phone_status, p.comment_count AS phone_comments`,
    `takedown_requests t LEFT JOIN phones p ON p.e164 = t.e164 LEFT JOIN users r ON r.id = t.reviewed_by`,
    where,
    query.filter === "pending" || query.filter === "pending_email" ? "t.created_at ASC, t.id ASC" : "t.created_at DESC, t.id DESC",
    args,
    query.page,
    query.perPage,
  );
  return { items: rows.map((r) => ({ ...r, ...phoneFields(r.e164) })), total, page: query.page, per_page: query.perPage };
}

export type TakedownReview = { ok: true } | { ok: false; error: "not_found" | "not_pending" };

export async function reviewTakedown(id: number, action: "approve" | "reject", note: string | null, adminId: number): Promise<TakedownReview> {
  const row = await db().prepare("SELECT e164, status FROM takedown_requests WHERE id = ?").bind(id).first<{ e164: string; status: string }>();
  if (!row) return { ok: false, error: "not_found" };
  if (row.status !== "pending") return { ok: false, error: "not_pending" };
  if (action === "reject") {
    await db()
      .prepare(
        `UPDATE takedown_requests SET status = 'rejected', admin_note = ?, reviewed_by = ?, reviewed_at = unixepoch(),
           updated_at = unixepoch() WHERE id = ?`,
      )
      .bind(note, adminId, id)
      .run();
    return { ok: true };
  }
  const phoneId = await setPhoneStatus(row.e164, "takedown");
  if (phoneId === null) return { ok: false, error: "not_found" };
  await db()
    .prepare(
      `UPDATE takedown_requests SET status = 'approved', phone_id = ?1, admin_note = CASE WHEN id = ?4 THEN ?2 ELSE admin_note END,
         reviewed_by = ?3, reviewed_at = unixepoch(), updated_at = unixepoch()
       WHERE id = ?4 OR (e164 = ?5 AND status = 'pending')`,
    )
    .bind(phoneId, note, adminId, id, row.e164)
    .run();
  return { ok: true };
}

export type AdminPhone = {
  id: number;
  e164: string;
  status: string;
  comment_count: number;
  report_count: number;
  risk_score: number;
  hidden_count: number;
  takedown_at: number | null;
  last_reported_at: number | null;
  updated_at: number;
  phone_slug: string;
  phone_display: string;
};

export type PhoneQuery = { filter: PhoneFilter; q: string; page: number; perPage: number };

export async function listAdminPhones(query: PhoneQuery): Promise<Page<AdminPhone> & { lookup: string | null }> {
  const where: string[] = [];
  const args: Bind[] = [];
  let lookup: string | null = null;
  if (query.q) {
    const phone = parsePhone(query.q);
    if (phone) {
      lookup = phone.e164;
      where.push("e164 = ?");
      args.push(phone.e164);
    } else {
      const digits = query.q.replace(/\D/g, "");
      where.push("(national LIKE ? OR e164 LIKE ?)");
      args.push(`${digits || "-"}%`, `%${digits || "-"}%`);
    }
  }
  if (!lookup) {
    if (query.filter === "blocked") where.push("status != 'active'");
    else if (query.filter !== "all") {
      where.push("status = ?");
      args.push(query.filter);
    }
  }
  const { rows, total } = await paged<Omit<AdminPhone, "phone_slug" | "phone_display">>(
    `id, e164, status, comment_count, report_count, risk_score, takedown_at, last_reported_at, updated_at,
     (SELECT COUNT(*) FROM comments c WHERE c.phone_id = phones.id AND c.status != 'visible') AS hidden_count`,
    "phones",
    where,
    query.filter === "active" || query.filter === "all" ? "last_reported_at DESC, id DESC" : "updated_at DESC, id DESC",
    args,
    query.page,
    query.perPage,
  );
  return { items: rows.map((r) => ({ ...r, ...phoneFields(r.e164) })), total, page: query.page, per_page: query.perPage, lookup };
}

export async function setPhoneStatus(e164: string, status: PhoneStatus): Promise<number | null> {
  const phone = phoneFromE164(e164);
  if (!phone) return null;
  const row = await db()
    .prepare(
      `INSERT INTO phones (e164, country, national, carrier, status, takedown_at)
       VALUES (?1, ?2, ?3, ?4, ?5, CASE WHEN ?5 = 'takedown' THEN unixepoch() END)
       ON CONFLICT(e164) DO UPDATE SET status = excluded.status,
         takedown_at = CASE WHEN excluded.status = 'takedown' THEN COALESCE(phones.takedown_at, unixepoch()) END,
         updated_at = unixepoch()
       RETURNING id`,
    )
    .bind(phone.e164, phone.country, phone.national, phone.carrier, status)
    .first<{ id: number }>();
  purgePhoneCache(phone.slug);
  return row?.id ?? null;
}

export function pick<T extends string>(value: string | null, options: readonly T[], fallback: T): T {
  return options.find((o) => o === value) ?? fallback;
}

export function pageParams(sp: URLSearchParams): { page: number; perPage: number; q: string } {
  const page = Number(sp.get("page"));
  const perPage = Number(sp.get("per_page"));
  return {
    page: Number.isInteger(page) && page >= 1 && page <= 10000 ? page : 1,
    perPage: PER_PAGE_OPTIONS.find((n) => n === perPage) ?? PER_PAGE_OPTIONS[0],
    q: (sp.get("q") ?? "").trim().slice(0, 100),
  };
}
