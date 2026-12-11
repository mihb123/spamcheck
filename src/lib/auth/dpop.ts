import { calculateJwkThumbprint, EmbeddedJWK, jwtVerify, SignJWT, type JWK } from "jose";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/http";
import { siteUrl } from "@/lib/site";
import { b64url, now, randomToken, sha256 } from "./crypto";

export const ACCESS_TTL = 15 * 60;
const PROOF_MAX_AGE = 5 * 60;

let signingKey: Promise<Uint8Array> | null = null;

function key(): Promise<Uint8Array> {
  signingKey ??= (async () => {
    const select = db().prepare("SELECT value FROM app_secrets WHERE name = 'access_token_hs256'");
    let row = await select.first<{ value: string }>();
    if (!row) {
      await db()
        .prepare("INSERT OR IGNORE INTO app_secrets (name, value) VALUES ('access_token_hs256', ?)")
        .bind(randomToken(48))
        .run();
      row = await select.first<{ value: string }>();
    }
    if (!row) throw new Error("missing access token secret");
    return new TextEncoder().encode(row.value);
  })().catch((err) => {
    signingKey = null;
    throw err;
  });
  return signingKey;
}

export type AccessClaims = { userId: number; sessionId: string; jkt: string };

export async function signAccessToken(c: AccessClaims): Promise<string> {
  return new SignJWT({ sid: c.sessionId, cnf: { jkt: c.jkt } })
    .setProtectedHeader({ alg: "HS256", typ: "at+jwt" })
    .setSubject(String(c.userId))
    .setIssuedAt()
    .setExpirationTime(now() + ACCESS_TTL)
    .sign(await key());
}

export async function verifyAccessToken(token: string): Promise<AccessClaims> {
  try {
    const { payload } = await jwtVerify(token, await key(), { algorithms: ["HS256"], typ: "at+jwt" });
    const jkt = (payload.cnf as { jkt?: unknown } | undefined)?.jkt;
    const userId = Number(payload.sub);
    if (typeof payload.sid !== "string" || typeof jkt !== "string" || !Number.isInteger(userId)) throw new Error("claims");
    return { userId, sessionId: payload.sid, jkt };
  } catch (err) {
    if ((err as { code?: string }).code === "ERR_JWT_EXPIRED") {
      throw new ApiError(401, "token_expired", "Access token expired", { "www-authenticate": 'DPoP error="invalid_token"' });
    }
    throw new ApiError(401, "invalid_token", "Invalid access token", { "www-authenticate": 'DPoP error="invalid_token"' });
  }
}

function dpopError(code: string, message: string): ApiError {
  return new ApiError(401, code, message, { "www-authenticate": 'DPoP error="invalid_dpop_proof"' });
}

export async function verifyDpopProof(req: Request, accessToken?: string): Promise<string> {
  const proof = req.headers.get("dpop");
  if (!proof) throw dpopError("dpop_required", "Missing DPoP proof");
  let payload;
  let jwk: JWK | undefined;
  try {
    const res = await jwtVerify(proof, EmbeddedJWK, { typ: "dpop+jwt", algorithms: ["ES256"] });
    payload = res.payload;
    jwk = res.protectedHeader.jwk;
  } catch {
    throw dpopError("invalid_dpop", "Invalid DPoP proof");
  }
  if (!jwk || jwk.kty !== "EC" || jwk.crv !== "P-256" || "d" in jwk) throw dpopError("invalid_dpop", "Invalid DPoP key");
  if (payload.htm !== req.method) throw dpopError("invalid_dpop", "DPoP htm mismatch");
  const url = new URL(req.url);
  const htu = typeof payload.htu === "string" ? payload.htu.split(/[?#]/)[0] : "";
  if (htu !== url.origin + url.pathname && htu !== siteUrl(url.pathname)) throw dpopError("invalid_dpop", "DPoP htu mismatch");
  const t = now();
  if (typeof payload.iat !== "number" || Math.abs(t - payload.iat) > PROOF_MAX_AGE) throw dpopError("invalid_dpop", "DPoP proof expired");
  if (typeof payload.jti !== "string" || payload.jti.length < 8 || payload.jti.length > 128) throw dpopError("invalid_dpop", "Invalid DPoP jti");
  if (accessToken !== undefined && payload.ath !== b64url(await sha256(accessToken))) throw dpopError("invalid_dpop", "DPoP ath mismatch");
  const res = await db()
    .prepare("INSERT INTO dpop_jtis (jti, expires_at) VALUES (?, ?) ON CONFLICT (jti) DO NOTHING")
    .bind(payload.jti, t + PROOF_MAX_AGE * 2)
    .run();
  if (!res.meta.changes) throw dpopError("dpop_replay", "DPoP proof already used");
  if (Math.random() < 0.01) await db().prepare("DELETE FROM dpop_jtis WHERE expires_at < ?").bind(t).run();
  return calculateJwkThumbprint(jwk);
}
