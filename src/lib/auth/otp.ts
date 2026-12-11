import type { Locale } from "@/i18n/routing";
import { sendOtpEmail } from "@/lib/email";
import { db } from "@/lib/db";
import { now, randomDigits, safeEqual, sha256Hex } from "./crypto";
import { enforceRateLimit } from "@/lib/rate-limit";

export type OtpPurpose = "register" | "login" | "reset_password" | "takedown";
export type OtpResult = "ok" | "invalid" | "expired" | "blocked";

export const OTP_TTL = 10 * 60;
export const OTP_MAX_ATTEMPTS = 5;

const codeHash = (purpose: OtpPurpose, email: string, code: string) => sha256Hex(`${purpose}:${email.toLowerCase()}:${code}`);

export async function createOtp(email: string, purpose: OtpPurpose, ip: string): Promise<string> {
  const code = randomDigits(6);
  const t = now();
  await db().batch([
    db().prepare("DELETE FROM email_otps WHERE expires_at < ?").bind(t - 86400),
    db()
      .prepare("UPDATE email_otps SET used_at = ? WHERE email = ? AND purpose = ? AND used_at IS NULL")
      .bind(t, email, purpose),
    db()
      .prepare("INSERT INTO email_otps (email, purpose, code_hash, expires_at, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(email, purpose, await codeHash(purpose, email, code), t + OTP_TTL, ip, t),
  ]);
  return code;
}

export async function verifyOtp(email: string, purpose: OtpPurpose, code: string): Promise<OtpResult> {
  const row = await db()
    .prepare(
      `SELECT id, code_hash, attempts, expires_at FROM email_otps
       WHERE email = ? AND purpose = ? AND used_at IS NULL ORDER BY id DESC LIMIT 1`,
    )
    .bind(email, purpose)
    .first<{ id: number; code_hash: string; attempts: number; expires_at: number }>();
  if (!row) return "expired";
  if (row.attempts >= OTP_MAX_ATTEMPTS) return "blocked";
  if (row.expires_at < now()) return "expired";
  if (!safeEqual(row.code_hash, await codeHash(purpose, email, code))) {
    await db().prepare("UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?").bind(row.id).run();
    return row.attempts + 1 >= OTP_MAX_ATTEMPTS ? "blocked" : "invalid";
  }
  const res = await db()
    .prepare("UPDATE email_otps SET used_at = ? WHERE id = ? AND used_at IS NULL")
    .bind(now(), row.id)
    .run();
  return res.meta.changes ? "ok" : "expired";
}

export async function sendVerificationOtp(user: { id: number; email: string }, ip: string, locale: Locale): Promise<void> {
  await enforceRateLimit(`otp-send:user:${user.id}:min`, 1, 60);
  await enforceRateLimit(`otp-send:user:${user.id}:hour`, 5, 3600);
  const code = await createOtp(user.email, "register", ip);
  await sendOtpEmail(user.email, code, locale, OTP_TTL / 60);
}
