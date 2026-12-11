import { db } from "@/lib/db";
import { now } from "@/lib/auth/crypto";
import { verifyOtp } from "@/lib/auth/otp";
import { enforceRateLimit } from "@/lib/rate-limit";
import { authenticate } from "@/lib/auth/session";
import { publicUser } from "@/lib/auth/user";
import { clientIp } from "@/lib/client-info";
import { ApiError, ok, readBody, route, str } from "@/lib/http";

export const POST = route(async (req) => {
  const { user } = await authenticate(req, { apiKey: "deny" });
  await enforceRateLimit(`otp-verify:ip:${clientIp(req.headers)}`, 10, 600);
  if (user.emailVerified) throw new ApiError(409, "already_verified", "Email already verified");
  const otp = str(await readBody(req), "otp");
  if (!/^\d{6}$/.test(otp)) throw new ApiError(400, "invalid_otp", "OTP must be 6 digits");
  const result = await verifyOtp(user.email, "register", otp);
  if (result === "invalid") throw new ApiError(400, "invalid_otp", "Wrong code");
  if (result === "expired") throw new ApiError(400, "otp_expired", "Code expired, request a new one");
  if (result === "blocked") throw new ApiError(429, "otp_blocked", "Too many wrong attempts, request a new code");
  await db().prepare("UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ?").bind(now(), now(), user.id).run();
  return ok({ user: publicUser({ ...user, emailVerified: true }) });
});
