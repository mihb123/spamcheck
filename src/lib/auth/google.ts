import { env } from "cloudflare:workers";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/http";
import { hashPassword, now, randomPassword } from "./crypto";
import type { UserRow } from "./user";

const JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const USER_COLS = "id, email, display_name, avatar_url, email_verified_at, status";

export type GoogleProfile = { sub: string; email: string; name: string; picture: string | null };

export function googleClientId(): string {
  return env.GOOGLE_CLIENT_ID?.trim() ?? "";
}

export async function verifyGoogleCredential(credential: string, nonce: string): Promise<GoogleProfile> {
  const clientId = googleClientId();
  if (!clientId) throw new ApiError(404, "google_disabled", "Google sign-in is not enabled");
  let payload;
  try {
    ({ payload } = await jwtVerify(credential, JWKS, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: clientId,
      algorithms: ["RS256"],
    }));
  } catch {
    throw new ApiError(401, "invalid_google_token", "Invalid Google credential");
  }
  const email = typeof payload.email === "string" ? payload.email.toLowerCase() : "";
  if (payload.nonce !== nonce || !payload.sub || !email) throw new ApiError(401, "invalid_google_token", "Invalid Google credential");
  if (payload.email_verified !== true) throw new ApiError(403, "google_email_unverified", "Google email is not verified");
  const picture = typeof payload.picture === "string" && payload.picture.startsWith("https://") && payload.picture.length <= 1000 ? payload.picture : null;
  return { sub: payload.sub, email, name: typeof payload.name === "string" ? payload.name : "", picture };
}

function displayName(p: GoogleProfile): string {
  const name = p.name.replace(/\s+/g, " ").trim().slice(0, 40);
  return name.length >= 2 ? name : p.email.split("@")[0].slice(0, 40);
}

export async function upsertGoogleUser(p: GoogleProfile): Promise<{ user: UserRow; created: boolean; password?: string }> {
  const bySub = await db().prepare(`SELECT ${USER_COLS} FROM users WHERE google_sub = ?`).bind(p.sub).first<UserRow>();
  if (bySub) {
    if (p.picture && p.picture !== bySub.avatar_url) {
      await db().prepare("UPDATE users SET avatar_url = ?, updated_at = ? WHERE id = ?").bind(p.picture, now(), bySub.id).run();
    }
    return { user: { ...bySub, avatar_url: p.picture ?? bySub.avatar_url }, created: false };
  }
  const t = now();
  const password = randomPassword(12);
  const hash = await hashPassword(password);
  const inserted = await db()
    .prepare(
      `INSERT INTO users (email, password_hash, display_name, email_verified_at, google_sub, avatar_url) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (email) DO NOTHING RETURNING ${USER_COLS}`,
    )
    .bind(p.email, hash, displayName(p), t, p.sub, p.picture)
    .first<UserRow>();
  if (inserted) return { user: inserted, created: true, password };
  const existing = await db()
    .prepare(`SELECT ${USER_COLS} FROM users WHERE email = ? AND google_sub IS NULL`)
    .bind(p.email)
    .first<UserRow>();
  if (!existing) throw new ApiError(409, "google_account_conflict", "Email is linked to another Google account");
  const stmts = [
    db()
      .prepare(
        `UPDATE users SET google_sub = ?, avatar_url = COALESCE(?, avatar_url), email_verified_at = COALESCE(email_verified_at, ?),
           password_hash = CASE WHEN email_verified_at IS NULL THEN ? ELSE password_hash END, updated_at = ?
         WHERE id = ? AND google_sub IS NULL`,
      )
      .bind(p.sub, p.picture, t, hash, t, existing.id),
  ];
  if (existing.email_verified_at === null) {
    stmts.unshift(db().prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").bind(t, existing.id));
  }
  await db().batch(stmts);
  const user = { ...existing, avatar_url: p.picture ?? existing.avatar_url, email_verified_at: existing.email_verified_at ?? t };
  return { user, created: false, password: existing.email_verified_at === null ? password : undefined };
}
