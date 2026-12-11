import { db } from "@/lib/db";
import { ApiError } from "@/lib/http";
import { now, randomToken, sha256Hex } from "./crypto";
import { toAuthUser, type AuthUser, type UserRow } from "./user";

export const API_KEY_PREFIX = "spc_";
const DISPLAY_LEN = 12;
const MAX_ACTIVE_KEYS = 20;

export type ApiKeyView = { id: number; name: string; prefix: string; last_used_at: number | null; created_at: number };

export async function listApiKeys(userId: number): Promise<ApiKeyView[]> {
  const { results } = await db()
    .prepare(
      `SELECT id, name, prefix, last_used_at, created_at FROM api_keys
       WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC, id DESC`,
    )
    .bind(userId)
    .all<ApiKeyView>();
  return results;
}

export async function createApiKey(userId: number, name: string): Promise<ApiKeyView & { key: string }> {
  const active = await db()
    .prepare("SELECT count(*) AS n FROM api_keys WHERE user_id = ? AND revoked_at IS NULL")
    .bind(userId)
    .first<{ n: number }>();
  if ((active?.n ?? 0) >= MAX_ACTIVE_KEYS) {
    throw new ApiError(409, "too_many_keys", `At most ${MAX_ACTIVE_KEYS} active API keys per account`);
  }
  const key = API_KEY_PREFIX + randomToken(32);
  const row = await db()
    .prepare(
      `INSERT INTO api_keys (user_id, name, prefix, key_hash, created_at) VALUES (?, ?, ?, ?, ?)
       RETURNING id, name, prefix, last_used_at, created_at`,
    )
    .bind(userId, name, key.slice(0, DISPLAY_LEN), await sha256Hex(key), now())
    .first<ApiKeyView>();
  if (!row) throw new Error("insert api key failed");
  return { ...row, key };
}

export async function revokeApiKey(userId: number, id: number): Promise<void> {
  const res = await db()
    .prepare("UPDATE api_keys SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL")
    .bind(now(), id, userId)
    .run();
  if (!res.meta.changes) throw new ApiError(404, "not_found", "API key not found");
}

export async function authenticateApiKey(key: string): Promise<{ user: AuthUser; apiKeyId: number } | null> {
  const row = await db()
    .prepare(
      `SELECT k.id AS key_id, k.last_used_at, u.id, u.email, u.display_name, u.avatar_url, u.email_verified_at, u.status
       FROM api_keys k JOIN users u ON u.id = k.user_id
       WHERE k.key_hash = ? AND k.revoked_at IS NULL`,
    )
    .bind(await sha256Hex(key))
    .first<UserRow & { key_id: number; last_used_at: number | null }>();
  if (!row || row.status !== "active") return null;
  const t = now();
  if (row.last_used_at === null || t - row.last_used_at >= 60) {
    await db().prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?").bind(t, row.key_id).run();
  }
  return { user: toAuthUser(row), apiKeyId: row.key_id };
}
