import { OTP_TTL, sendVerificationOtp } from "@/lib/auth/otp";
import { authenticate } from "@/lib/auth/session";
import { pickLocale } from "@/lib/email";
import { ApiError, clientIp, json, route } from "@/lib/api-route";

const send = route(async (req) => {
  const { user } = await authenticate(req, { apiKey: "deny" });
  if (user.emailVerified) throw new ApiError(409, "already_verified", "Email already verified");
  await sendVerificationOtp(user, clientIp(req), pickLocale(new URL(req.url).searchParams.get("locale")));
  return json({ sent: true, expires_in: OTP_TTL }, 201);
});

export const GET = send;
export const POST = send;
