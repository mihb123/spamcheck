import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/crypto";
import { verifyDpopProof } from "@/lib/auth/dpop";
import { displayNameInput, emailInput, passwordInput } from "@/lib/auth/input";
import { sendVerificationOtp } from "@/lib/auth/otp";
import { enforceRateLimit } from "@/lib/rate-limit";
import { authResponse, createSession } from "@/lib/auth/session";
import { toAuthUser, type UserRow } from "@/lib/auth/user";
import { pickLocale } from "@/lib/email";
import { clientIp } from "@/lib/client-info";
import { ApiError, readBody, route } from "@/lib/http";

const taken = () => new ApiError(409, "email_taken", "Email already registered");

export const POST = route(async (req) => {
  const ip = clientIp(req.headers);
  await enforceRateLimit(`register:ip:${ip}`, 5, 3600);
  const body = await readBody(req);
  const email = emailInput(body);
  const password = passwordInput(body, true);
  const displayName = displayNameInput(body);
  const jkt = await verifyDpopProof(req);
  if (await db().prepare("SELECT 1 FROM users WHERE email = ?").bind(email).first()) throw taken();
  const row = await db()
    .prepare(
      `INSERT INTO users (email, password_hash, display_name) VALUES (?, ?, ?)
       ON CONFLICT (email) DO NOTHING RETURNING id, email, display_name, avatar_url, email_verified_at, status`,
    )
    .bind(email, await hashPassword(password), displayName)
    .first<UserRow>();
  if (!row) throw taken();
  const session = await createSession(req, row.id, jkt);
  await sendVerificationOtp(row, ip, pickLocale(body.locale)).catch((err) => console.error("send otp", err));
  return authResponse(session, toAuthUser(row), 201);
});
