import { db } from "@/lib/db";
import { hashPassword, now } from "@/lib/auth/crypto";
import { verifyDpopProof } from "@/lib/auth/dpop";
import { emailInput } from "@/lib/auth/input";
import { verifyOtp } from "@/lib/auth/otp";
import { enforceRateLimit } from "@/lib/rate-limit";
import { authResponse, createSession } from "@/lib/auth/session";
import { toAuthUser, type UserRow } from "@/lib/auth/user";
import { clientIp } from "@/lib/client-info";
import { ApiError, invalid, readBody, route, str } from "@/lib/http";

export const POST = route(async (req) => {
  await enforceRateLimit(`password-reset:ip:${clientIp(req.headers)}`, 10, 600);
  const body = await readBody(req);
  const email = emailInput(body);
  const otp = str(body, "otp");
  if (!/^\d{6}$/.test(otp)) throw new ApiError(400, "invalid_otp", "OTP must be 6 digits");
  const password = typeof body.new_password === "string" ? body.new_password : "";
  if (password.length < 8 || password.length > 128) throw invalid("password", "Password must be 8-128 characters");
  const jkt = await verifyDpopProof(req);
  const result = await verifyOtp(email, "reset_password", otp);
  if (result === "invalid") throw new ApiError(400, "invalid_otp", "Wrong code");
  if (result === "expired") throw new ApiError(400, "otp_expired", "Code expired, request a new one");
  if (result === "blocked") throw new ApiError(429, "otp_blocked", "Too many wrong attempts, request a new code");
  const t = now();
  const row = await db()
    .prepare(
      `UPDATE users SET password_hash = ?, email_verified_at = COALESCE(email_verified_at, ?), updated_at = ?
       WHERE email = ? RETURNING id, email, display_name, avatar_url, email_verified_at, status`,
    )
    .bind(await hashPassword(password), t, t, email)
    .first<UserRow>();
  if (!row) throw new ApiError(400, "otp_expired", "Code expired, request a new one");
  if (row.status !== "active") throw new ApiError(403, "account_disabled", "Account is disabled");
  await db().prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").bind(t, row.id).run();
  return authResponse(await createSession(req, row.id, jkt), toAuthUser(row));
});
