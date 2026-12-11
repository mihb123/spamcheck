import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { db } from "@/lib/db";
import { clientIp } from "@/lib/client-info";
import { ApiError, ok, userAgent } from "@/lib/http";
import { siteUrl } from "@/lib/site";
import { authenticateApiKey, API_KEY_PREFIX } from "./api-keys";
import { now, randomToken, sha256Hex } from "./crypto";
import { ACCESS_TTL, signAccessToken, verifyAccessToken, verifyDpopProof } from "./dpop";
import { isAdmin, publicUser, toAuthUser, type AuthUser, type UserRow } from "./user";

export const REFRESH_COOKIE = "sc_rt";
export const REFRESH_TTL = 30 * 24 * 3600;

function cookieAttrs(maxAge: number): string {
  const secure = siteUrl().startsWith("https://") ? "; Secure" : "";
  return `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function refreshCookie(token: string): string {
  return `${REFRESH_COOKIE}=${token}; ${cookieAttrs(REFRESH_TTL)}`;
}

export function clearRefreshCookie(): string {
  return `${REFRESH_COOKIE}=; ${cookieAttrs(0)}`;
}

export function readRefreshCookie(req: Request): string {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === REFRESH_COOKIE) return v.join("=");
  }
  return "";
}

export type Auth = { user: AuthUser; sessionId?: string; apiKeyId?: number };

export type IssuedSession = { accessToken: string; refreshToken: string; expiresIn: number };

export async function createSession(req: Request, userId: number, jkt: string): Promise<IssuedSession> {
  const id = crypto.randomUUID();
  const refreshToken = randomToken(32);
  await db()
    .prepare(
      `INSERT INTO sessions (id, user_id, refresh_token_hash, jkt, ip, user_agent, expires_at, last_used_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, userId, await sha256Hex(refreshToken), jkt, clientIp(req.headers), userAgent(req), now() + REFRESH_TTL, now())
    .run();
  return { accessToken: await signAccessToken({ userId, sessionId: id, jkt }), refreshToken, expiresIn: ACCESS_TTL };
}

export async function rotateSession(req: Request, refreshToken: string, jkt: string): Promise<IssuedSession & { user: AuthUser }> {
  const fail = new ApiError(401, "invalid_refresh_token", "Invalid or expired session");
  if (!refreshToken) throw fail;
  const hash = await sha256Hex(refreshToken);
  const row = await db()
    .prepare(
      `SELECT s.id AS sid, s.jkt, s.expires_at, s.revoked_at, u.id, u.email, u.display_name, u.avatar_url, u.email_verified_at, u.status
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.refresh_token_hash = ?`,
    )
    .bind(hash)
    .first<UserRow & { sid: string; jkt: string; expires_at: number; revoked_at: number | null }>();
  if (!row || row.revoked_at !== null || row.expires_at < now() || row.status !== "active" || row.jkt !== jkt) throw fail;
  const next = randomToken(32);
  const res = await db()
    .prepare(
      `UPDATE sessions SET refresh_token_hash = ?, ip = ?, user_agent = ?, last_used_at = ?, expires_at = ?
       WHERE id = ? AND refresh_token_hash = ? AND revoked_at IS NULL`,
    )
    .bind(await sha256Hex(next), clientIp(req.headers), userAgent(req), now(), now() + REFRESH_TTL, row.sid, hash)
    .run();
  if (!res.meta.changes) throw fail;
  return {
    accessToken: await signAccessToken({ userId: row.id, sessionId: row.sid, jkt }),
    refreshToken: next,
    expiresIn: ACCESS_TTL,
    user: toAuthUser(row),
  };
}

export async function revokeSession(refreshToken: string): Promise<void> {
  if (!refreshToken) return;
  await db()
    .prepare("UPDATE sessions SET revoked_at = ? WHERE refresh_token_hash = ? AND revoked_at IS NULL")
    .bind(now(), await sha256Hex(refreshToken))
    .run();
}

async function sessionUser(sessionId: string, userId: number): Promise<AuthUser | null> {
  const row = await db()
    .prepare(
      `SELECT u.id, u.email, u.display_name, u.avatar_url, u.email_verified_at, u.status
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.id = ? AND s.user_id = ? AND s.revoked_at IS NULL AND s.expires_at > ?`,
    )
    .bind(sessionId, userId, now())
    .first<UserRow>();
  return row && row.status === "active" ? toAuthUser(row) : null;
}

const unauthorized = () =>
  new ApiError(401, "unauthorized", "Authentication required", { "www-authenticate": 'DPoP algs="ES256", Bearer' });

export async function authenticate(req: Request, opts: { apiKey: "allow" | "deny" | "only" }): Promise<Auth> {
  const header = req.headers.get("authorization") ?? "";
  const [scheme, token = ""] = header.split(/\s+/, 2);
  if (/^bearer$/i.test(scheme ?? "") && token.startsWith(API_KEY_PREFIX)) {
    if (opts.apiKey === "deny") throw new ApiError(403, "session_only", "This endpoint cannot be called with an API key");
    const auth = await authenticateApiKey(token);
    if (!auth) throw new ApiError(401, "invalid_api_key", "Invalid or revoked API key");
    return auth;
  }
  if (opts.apiKey === "only") throw new ApiError(401, "api_key_required", "API key required: Authorization: Bearer spc_…");
  if (!/^dpop$/i.test(scheme ?? "") || !token) throw unauthorized();
  const claims = await verifyAccessToken(token);
  const jkt = await verifyDpopProof(req, token);
  if (jkt !== claims.jkt) throw new ApiError(401, "invalid_dpop", "DPoP key does not match token");
  const user = await sessionUser(claims.sessionId, claims.userId);
  if (!user) throw new ApiError(401, "invalid_token", "Session revoked or expired");
  return { user, sessionId: claims.sessionId };
}

export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  const token = (await cookies()).get(REFRESH_COOKIE)?.value;
  if (!token) return null;
  const row = await db()
    .prepare(
      `SELECT u.id, u.email, u.display_name, u.avatar_url, u.email_verified_at, u.status
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.refresh_token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?`,
    )
    .bind(await sha256Hex(token), now())
    .first<UserRow>();
  return row && row.status === "active" ? toAuthUser(row) : null;
});

export function authResponse(s: IssuedSession, user: AuthUser, status = 200): Response {
  return ok(
    { access_token: s.accessToken, token_type: "DPoP", expires_in: s.expiresIn, user: publicUser(user) },
    status,
    { "set-cookie": refreshCookie(s.refreshToken) },
  );
}

export async function requireAdmin(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) notFound();
  return user;
}

export async function authenticateAdmin(req: Request): Promise<Auth> {
  const auth = await authenticate(req, { apiKey: "deny" });
  if (!isAdmin(auth.user)) throw new ApiError(404, "not_found", "Not found");
  return auth;
}
