import { db } from "@/lib/db";
import { ApiError } from "@/lib/api-route";
import { now } from "./crypto";

export async function rateLimit(key: string, limit: number, windowSec: number): Promise<void> {
  const t = now();
  const start = t - (t % windowSec);
  const row = await db()
    .prepare(
      `INSERT INTO rate_limits (key, window_start, count, expires_at) VALUES (?1, ?2, 1, ?3)
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN rate_limits.window_start = excluded.window_start THEN rate_limits.count + 1 ELSE 1 END,
         window_start = excluded.window_start,
         expires_at = excluded.expires_at
       RETURNING count`,
    )
    .bind(key, start, start + windowSec)
    .first<{ count: number }>();
  if (Math.random() < 0.02) await cleanupExpired(t);
  if ((row?.count ?? 0) > limit) {
    const retry = Math.max(1, start + windowSec - t);
    throw new ApiError(429, "rate_limited", "Too many requests, try again later", { "retry-after": String(retry) });
  }
}

async function cleanupExpired(t: number): Promise<void> {
  await db().batch([
    db().prepare("DELETE FROM rate_limits WHERE expires_at < ?").bind(t),
    db().prepare("DELETE FROM dpop_jtis WHERE expires_at < ?").bind(t),
    db().prepare("DELETE FROM email_otps WHERE expires_at < ?").bind(t - 86400),
  ]);
}
