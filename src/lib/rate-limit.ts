import { db } from "@/lib/db";
import { ApiError } from "@/lib/http";

export async function rateLimit(key: string, limit: number, windowSec: number): Promise<boolean> {
  const now = Math.floor(Date.now() / 1000);
  const windowStart = now - (now % windowSec);
  const row = await db()
    .prepare(
      `INSERT INTO rate_limits (key, window_start, count, expires_at) VALUES (?1, ?2, 1, ?3)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN rate_limits.window_start = excluded.window_start THEN rate_limits.count + 1 ELSE 1 END,
         window_start = excluded.window_start,
         expires_at = excluded.expires_at
       RETURNING count`,
    )
    .bind(key, windowStart, windowStart + windowSec)
    .first<{ count: number }>();
  if (Math.random() < 0.01) await db().prepare("DELETE FROM rate_limits WHERE expires_at < ?").bind(now).run();
  return (row?.count ?? 0) <= limit;
}

export async function enforceRateLimit(key: string, limit: number, windowSec: number): Promise<void> {
  if (await rateLimit(key, limit, windowSec)) return;
  const now = Math.floor(Date.now() / 1000);
  const retry = Math.max(1, windowSec - (now % windowSec));
  throw new ApiError(429, "rate_limited", "Too many requests, try again later", { "retry-after": String(retry) });
}
