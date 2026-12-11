import { db } from "@/lib/db";
import { emailInput } from "@/lib/auth/input";
import { createOtp, OTP_TTL } from "@/lib/auth/otp";
import { rateLimit, enforceRateLimit } from "@/lib/rate-limit";
import { pickLocale, sendOtpEmail } from "@/lib/email";
import { clientIp } from "@/lib/client-info";
import { ok, readBody, route } from "@/lib/http";

export const POST = route(async (req) => {
  const ip = clientIp(req.headers);
  await enforceRateLimit(`password-forgot:ip:${ip}`, 10, 3600);
  const body = await readBody(req);
  const email = emailInput(body);
  const sent = { sent: true, expires_in: OTP_TTL };
  if (!(await rateLimit(`password-forgot:email:${email}:min`, 1, 60))) return ok(sent);
  if (!(await rateLimit(`password-forgot:email:${email}:hour`, 5, 3600))) return ok(sent);
  const user = await db().prepare("SELECT email FROM users WHERE email = ? AND status = 'active'").bind(email).first<{ email: string }>();
  if (user) {
    const code = await createOtp(user.email, "reset_password", ip);
    await sendOtpEmail(user.email, code, pickLocale(body.locale), OTP_TTL / 60, "reset").catch((err) => console.error("send reset otp", err));
  }
  return ok(sent);
});
