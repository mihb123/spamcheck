import type { Locale } from "@/i18n/routing";
import { createOtp, OTP_TTL, verifyOtp, type OtpResult } from "@/lib/auth/otp";
import type { ClientInfo } from "@/lib/client-info";
import { cleanText, purgePhoneCache, refreshPhoneStats } from "@/lib/comments";
import { db } from "@/lib/db";
import { sendOtpEmail } from "@/lib/email";
import { phoneFromE164, type Phone } from "@/lib/phone";

export const REPORT_THRESHOLD = 3;

export type ReportResult = { ok: true; hidden: boolean } | { ok: false; error: "not_found" };

type ReportStats = { footprints: number; ips: number; users: number };

export function reachesThreshold(s: ReportStats): boolean {
  return s.footprints >= REPORT_THRESHOLD && (s.ips >= REPORT_THRESHOLD || s.users >= REPORT_THRESHOLD);
}

export async function reportComment(
  commentId: number,
  reasonInput: unknown,
  client: ClientInfo,
  userId: number | null,
): Promise<ReportResult> {
  const target = await db()
    .prepare(
      `SELECT c.phone_id, c.moderated_at, p.e164 FROM comments c JOIN phones p ON p.id = c.phone_id
       WHERE c.id = ? AND c.status = 'visible' AND p.status = 'active'`,
    )
    .bind(commentId)
    .first<{ phone_id: number; moderated_at: number | null; e164: string }>();
  if (!target) return { ok: false, error: "not_found" };
  const reason = cleanText(reasonInput, 500).slice(0, 500) || null;
  const since = target.moderated_at ?? 0;
  const [, , stats] = await db().batch<ReportStats>([
    db()
      .prepare(
        `INSERT INTO comment_reports (comment_id, footprint, reason, user_id, ip, user_agent, device_id, country)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8) ON CONFLICT(comment_id, footprint) DO NOTHING`,
      )
      .bind(commentId, client.footprint, reason, userId, client.ip, client.userAgent, client.deviceId, client.country),
    db()
      .prepare(
        `UPDATE comments SET report_count = (SELECT COUNT(*) FROM comment_reports WHERE comment_id = ?1 AND created_at > ?2),
           updated_at = unixepoch() WHERE id = ?1`,
      )
      .bind(commentId, since),
    db()
      .prepare(
        `SELECT COUNT(DISTINCT r.footprint) AS footprints, COUNT(DISTINCT r.ip) AS ips,
           COUNT(DISTINCT CASE WHEN u.email_verified_at IS NOT NULL THEN r.user_id END) AS users
         FROM comment_reports r LEFT JOIN users u ON u.id = r.user_id
         WHERE r.comment_id = ?1 AND r.created_at > ?2`,
      )
      .bind(commentId, since),
  ]);
  const s = stats?.results[0];
  if (!s || !reachesThreshold(s)) return { ok: true, hidden: false };
  const res = await db()
    .prepare("UPDATE comments SET status = 'hidden_pending', updated_at = unixepoch() WHERE id = ? AND status = 'visible'")
    .bind(commentId)
    .run();
  if (!res.meta.changes) return { ok: true, hidden: false };
  await refreshPhoneStats(target.phone_id);
  const phone = phoneFromE164(target.e164);
  if (phone) purgePhoneCache(phone.slug);
  return { ok: true, hidden: true };
}

export type TakedownInput = { phone: Phone; email: string; reason: string };

export async function requestTakedown(input: TakedownInput, client: ClientInfo, locale: Locale): Promise<void> {
  const { phone, email, reason } = input;
  const existing = await db()
    .prepare(
      `SELECT id FROM takedown_requests WHERE e164 = ? AND email = ? AND status IN ('pending_email', 'pending')
       ORDER BY id DESC LIMIT 1`,
    )
    .bind(phone.e164, email)
    .first<{ id: number }>();
  if (existing) {
    await db()
      .prepare("UPDATE takedown_requests SET reason = ?, updated_at = unixepoch() WHERE id = ?")
      .bind(reason, existing.id)
      .run();
  } else {
    await db()
      .prepare(
        `INSERT INTO takedown_requests (phone_id, e164, email, reason, ip, user_agent, device_id, country)
         VALUES ((SELECT id FROM phones WHERE e164 = ?1), ?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
      )
      .bind(phone.e164, email, reason, client.ip, client.userAgent, client.deviceId, client.country)
      .run();
  }
  const code = await createOtp(email, "takedown", client.ip);
  await sendOtpEmail(email, code, locale, OTP_TTL / 60, "takedown");
}

export async function confirmTakedownEmail(email: string, otp: string): Promise<OtpResult> {
  const result = await verifyOtp(email, "takedown", otp);
  if (result !== "ok") return result;
  await db()
    .prepare(
      `UPDATE takedown_requests SET status = 'pending', email_verified_at = unixepoch(), updated_at = unixepoch()
       WHERE email = ? AND status = 'pending_email'`,
    )
    .bind(email)
    .run();
  return result;
}
