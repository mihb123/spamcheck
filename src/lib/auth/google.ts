import { env } from "cloudflare:workers";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/http";
import { hashPassword, now, randomPassword } from "./crypto";
import type { UserRow } from "./user";

const JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const USER_COLS = "id, email, display_name, email_verified_at, status";

export type GoogleProfile = { sub: string; email: string; name: string };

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
  return { sub: payload.sub, email, name: typeof payload.name === "string" ? payload.name : "" };
}

function displayName(p: GoogleProfile): string {
  const name = p.name.replace(/\s+/g, " ").trim().slice(0, 40);
  return name.length >= 2 ? name : p.email.split("@")[0].slice(0, 40);
}

export async function upsertGoogleUser(p: GoogleProfile): Promise<{ user: UserRow; created: boolean; password?: string }> {
  const bySub = await db().prepare(`SELECT ${USER_COLS} FROM users WHERE google_sub = ?`).bind(p.sub).first<UserRow>();
  if (bySub) return { user: bySub, created: false };
  const t = now();
  const password = randomPassword(12);
  const hash = await hashPassword(password);
  const inserted = await db()
    .prepare(
      `INSERT INTO users (email, password_hash, display_name, email_verified_at, google_sub) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (email) DO NOTHING RETURNING ${USER_COLS}`,
    )
    .bind(p.email, hash, displayName(p), t, p.sub)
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
        `UPDATE users SET google_sub = ?, email_verified_at = COALESCE(email_verified_at, ?),
           password_hash = CASE WHEN email_verified_at IS NULL THEN ? ELSE password_hash END, updated_at = ?
         WHERE id = ? AND google_sub IS NULL`,
      )
      .bind(p.sub, t, hash, t, existing.id),
  ];
  if (existing.email_verified_at === null) {
    stmts.unshift(db().prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").bind(t, existing.id));
  }
  await db().batch(stmts);
  const user = { ...existing, email_verified_at: existing.email_verified_at ?? t };
  return { user, created: false, password: existing.email_verified_at === null ? password : undefined };
}
