import { emailInput } from "@/lib/auth/input";
import { clientIp } from "@/lib/client-info";
import { ApiError, ok, readBody, route, str } from "@/lib/http";
import { confirmTakedownEmail } from "@/lib/moderation";
import { enforceRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  const body = await readBody(req);
  await enforceRateLimit(`takedown-verify:ip:${clientIp(req.headers)}`, 10, 600);
  const email = emailInput(body);
  const otp = str(body, "otp");
  if (!/^\d{6}$/.test(otp)) throw new ApiError(400, "invalid_otp", "OTP must be 6 digits");
  const result = await confirmTakedownEmail(email, otp);
  if (result === "invalid") throw new ApiError(400, "invalid_otp", "Wrong code");
  if (result === "expired") throw new ApiError(400, "otp_expired", "Code expired, request a new one");
  if (result === "blocked") throw new ApiError(429, "otp_blocked", "Too many wrong attempts, request a new code");
  return ok({ verified: true });
});
