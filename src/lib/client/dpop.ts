import { get, update } from "idb-keyval";
import { calculateJwkThumbprint, exportJWK, SignJWT, type JWTPayload } from "jose";
import { b64url, sha256 } from "@/lib/auth/crypto";

const KEY = "spamcheck.dpop-key";

type Pair = { privateKey: CryptoKey; publicKey: CryptoKey };

let pairPromise: Promise<Pair> | null = null;

function keyPair(): Promise<Pair> {
  pairPromise ??= (async () => {
    const existing = await get<Pair>(KEY);
    if (existing?.privateKey && existing.publicKey) return existing;
    const created = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"])) as CryptoKeyPair;
    await update<Pair>(KEY, (old) => old ?? { privateKey: created.privateKey, publicKey: created.publicKey });
    const stored = await get<Pair>(KEY);
    if (!stored) throw new Error("DPoP key not stored");
    return stored;
  })().catch((err) => {
    pairPromise = null;
    throw err;
  });
  return pairPromise;
}

export async function dpopProof(method: string, url: string, accessToken?: string): Promise<string> {
  const { privateKey, publicKey } = await keyPair();
  const jwk = await exportJWK(publicKey);
  const payload: JWTPayload = { htm: method.toUpperCase(), htu: url, jti: crypto.randomUUID() };
  if (accessToken) payload.ath = b64url(await sha256(accessToken));
  return new SignJWT(payload).setProtectedHeader({ alg: "ES256", typ: "dpop+jwt", jwk }).setIssuedAt().sign(privateKey);
}

export async function dpopThumbprint(): Promise<string> {
  return calculateJwkThumbprint(await exportJWK((await keyPair()).publicKey));
}
