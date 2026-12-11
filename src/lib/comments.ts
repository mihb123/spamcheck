import { revalidatePath } from "next/cache";
import { getCatalog } from "@/lib/call-types";
import { DETAIL_MAX, DETAIL_MIN, isSafe, sortedCategories, typeIndex, typeWeight } from "@/lib/categories";
import type { ClientInfo } from "@/lib/client-info";
import { db } from "@/lib/db";
import { purgeEdgeCache } from "@/lib/edge-cache";
import { parsePhone, phoneFromE164, type Phone } from "@/lib/phone";

export type CommentInput = {
  phone: Phone;
  username: string;
  category: string;
  categoryDetail?: unknown;
  content: string;
  userId?: number | null;
  apiKeyId?: number | null;
  anonymous?: boolean;
};

export type CommentError = "invalid_username" | "invalid_content" | "invalid_category" | "invalid_detail" | "phone_locked";

export type CreateCommentResult = { ok: true; commentId: number; phoneId: number } | { ok: false; error: CommentError };

export type VoteError = "not_found" | "invalid_value";

export type VoteResult = { ok: true; helpful: number; unhelpful: number; value: number } | { ok: false; error: VoteError };

const PHONE_CANDIDATE = /\+?\d[\d\s.\-()]{6,}\d/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

export function maskContacts(text: string, ownE164?: string): string {
  return text
    .replace(EMAIL, "***@***")
    .replace(PHONE_CANDIDATE, (match) => {
      const d = match.replace(/\D/g, "");
      if (d.length < 8 || d.length > 15) return match;
      const parsed = parsePhone(match);
      if (parsed && parsed.e164 === ownE164) return match;
      if (!parsed && !/^(0|84)/.test(d)) return match;
      return `${d.slice(0, 3)}${"*".repeat(d.length - 3)}`;
    });
}

export function cleanText(s: unknown, max: number): string {
  if (typeof s !== "string") return "";
  return s
    .replace(/\r\n?/g, "\n")
    .replace(/[^\P{Cc}\n\t]/gu, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max + 1);
}

export async function refreshPhoneStats(phoneId: number): Promise<void> {
  const { results } = await db()
    .prepare(
      `SELECT category, COUNT(*) AS n,
         SUM(MAX(0.25, MIN(2.0, (1.0 + helpful_count) / (1.0 + unhelpful_count)))) AS m,
         MIN(created_at) AS first_at, MAX(created_at) AS last_at
       FROM comments WHERE phone_id = ? AND status = 'visible' GROUP BY category`,
    )
    .bind(phoneId)
    .all<{ category: string; n: number; m: number; first_at: number; last_at: number }>();
  const index = typeIndex(await getCatalog());
  let total = 0;
  let safe = 0;
  let weighted = 0;
  let mass = 0;
  let first: number | null = null;
  let last: number | null = null;
  const counts: Record<string, number> = {};
  for (const r of results) {
    counts[r.category] = r.n;
    total += r.n;
    if (isSafe(index, r.category)) safe += r.n;
    weighted += typeWeight(index, r.category) * r.m;
    mass += r.m;
    first = first === null ? r.first_at : Math.min(first, r.first_at);
    last = last === null ? r.last_at : Math.max(last, r.last_at);
  }
  const severity = mass > 0 ? weighted / mass : 0;
  const risk = total ? Math.min(100, Math.round(100 * severity * (0.4 + 0.6 * (1 - Math.exp(-total / 5))))) : 0;
  const sorted = sortedCategories(counts, index);
  const top = (sorted.find(([c]) => !isSafe(index, c)) ?? sorted[0])?.[0] ?? null;
  await db()
    .prepare(
      `UPDATE phones SET comment_count = ?2, report_count = ?3, risk_score = ?4, top_category = ?5,
         category_counts = ?6, first_reported_at = ?7, last_reported_at = ?8, updated_at = unixepoch()
       WHERE id = ?1`,
    )
    .bind(phoneId, total, total - safe, risk, top, JSON.stringify(counts), first, last)
    .run();
}

export function purgePhoneCache(slug: string): void {
  const paths = [`/${slug}`, `/vi/${slug}`, `/en/${slug}`, `/og/${slug}.png`, "/", "/vi", "/en", "/moi-nhat", "/vi/moi-nhat", "/en/moi-nhat"];
  for (const p of paths) {
    try {
      revalidatePath(p);
    } catch {}
  }
  purgeEdgeCache(paths.filter((p) => !p.startsWith("/vi") && !p.startsWith("/og/")));
}

const ANON_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function anonCode(len: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => ANON_ALPHABET[b % ANON_ALPHABET.length]).join("");
}

export async function ensureAnonName(userId: number): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const row = await db()
      .prepare("UPDATE users SET anon_name = COALESCE(anon_name, ?2) WHERE id = ?1 RETURNING anon_name")
      .bind(userId, anonCode(i < 4 ? 4 : 6))
      .first<{ anon_name: string }>()
      .catch((e: unknown) => {
        if (String(e).includes("UNIQUE")) return null;
        throw e;
      });
    if (row) return row.anon_name;
  }
  throw new Error("anon_name generation failed");
}

export async function createComment(input: CommentInput, client: ClientInfo): Promise<CreateCommentResult> {
  const { phone } = input;
  const anonymous = !!input.anonymous && !!input.userId;
  const username = anonymous ? "" : maskContacts(cleanText(input.username, 40).replace(/\s+/g, " "));
  if (!anonymous && (username.length < 2 || username.length > 40)) return { ok: false, error: "invalid_username" };
  const content = maskContacts(cleanText(input.content, 2000), phone.e164);
  if (content.length < 5 || content.length > 2000) return { ok: false, error: "invalid_content" };
  const type = (await getCatalog()).types.find((t) => t.key === input.category && t.active);
  if (!type) return { ok: false, error: "invalid_category" };
  let detail: string | null = null;
  if (type.needs_detail) {
    detail = maskContacts(cleanText(input.categoryDetail, DETAIL_MAX).replace(/\s+/g, " "), phone.e164);
    if (detail.length < DETAIL_MIN || detail.length > DETAIL_MAX) return { ok: false, error: "invalid_detail" };
  }

  const row = await db()
    .prepare(
      `INSERT INTO phones (e164, country, national, carrier) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(e164) DO UPDATE SET carrier = COALESCE(phones.carrier, excluded.carrier)
       RETURNING id, status`,
    )
    .bind(phone.e164, phone.country, phone.national, phone.carrier)
    .first<{ id: number; status: string }>();
  if (!row) throw new Error("phone upsert failed");
  if (row.status !== "active") return { ok: false, error: "phone_locked" };
  const author = anonymous && input.userId ? await ensureAnonName(input.userId) : username;

  const inserted = await db()
    .prepare(
      `INSERT INTO comments (phone_id, user_id, api_key_id, username, category, content, footprint, ip, user_agent,
         browser, browser_version, os, device_id, country, category_detail, is_anonymous)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16) RETURNING id`,
    )
    .bind(
      row.id,
      input.userId ?? null,
      input.apiKeyId ?? null,
      author,
      input.category,
      content,
      client.footprint,
      client.ip,
      client.userAgent,
      client.browser,
      client.browserVersion,
      client.os,
      client.deviceId,
      client.country,
      detail,
      anonymous ? 1 : 0,
    )
    .first<{ id: number }>();
  if (!inserted) throw new Error("comment insert failed");
  await refreshPhoneStats(row.id);
  purgePhoneCache(phone.slug);
  return { ok: true, commentId: inserted.id, phoneId: row.id };
}

export async function voteComment(commentId: number, value: number, client: ClientInfo, userId?: number | null): Promise<VoteResult> {
  if (value !== 1 && value !== -1 && value !== 0) return { ok: false, error: "invalid_value" };
  const target = await db()
    .prepare(
      `SELECT c.phone_id, p.e164 FROM comments c JOIN phones p ON p.id = c.phone_id
       WHERE c.id = ? AND c.status = 'visible' AND p.status = 'active'`,
    )
    .bind(commentId)
    .first<{ phone_id: number; e164: string }>();
  if (!target) return { ok: false, error: "not_found" };

  const write =
    value === 0
      ? db().prepare("DELETE FROM comment_votes WHERE comment_id = ? AND footprint = ?").bind(commentId, client.footprint)
      : db()
          .prepare(
            `INSERT INTO comment_votes (comment_id, footprint, value, user_id, ip, user_agent, device_id, country)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
             ON CONFLICT(comment_id, footprint) DO UPDATE SET value = excluded.value, updated_at = unixepoch()`,
          )
          .bind(commentId, client.footprint, value, userId ?? null, client.ip, client.userAgent, client.deviceId, client.country);
  const recount = db()
    .prepare(
      `UPDATE comments SET
         helpful_count = (SELECT COUNT(*) FROM comment_votes WHERE comment_id = ?1 AND value = 1),
         unhelpful_count = (SELECT COUNT(*) FROM comment_votes WHERE comment_id = ?1 AND value = -1),
         updated_at = unixepoch()
       WHERE id = ?1 RETURNING helpful_count, unhelpful_count`,
    )
    .bind(commentId);
  const [, counted] = await db().batch<{ helpful_count: number; unhelpful_count: number }>([write, recount]);
  const counts = counted?.results[0];
  await refreshPhoneStats(target.phone_id);
  const phone = phoneFromE164(target.e164);
  if (phone) purgePhoneCache(phone.slug);
  return { ok: true, helpful: counts?.helpful_count ?? 0, unhelpful: counts?.unhelpful_count ?? 0, value };
}
