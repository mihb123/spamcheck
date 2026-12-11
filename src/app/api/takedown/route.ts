import { emailInput } from "@/lib/auth/input";
import { clientInfo, clientIp } from "@/lib/client-info";
import { cleanText } from "@/lib/comments";
import { pickLocale } from "@/lib/email";
import { ApiError, invalid, ok, readBody, route, str } from "@/lib/http";
import { requestTakedown } from "@/lib/moderation";
import { parsePhone } from "@/lib/phone";
import { enforceRateLimit } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";

export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  const body = await readBody(req);
  const phone = parsePhone(str(body, "phone"));
  if (!phone) throw invalid("phone", "Invalid phone number");
  const email = emailInput(body);
  const reason = cleanText(body.reason, 1000);
  if (reason.length < 10 || reason.length > 1000) throw invalid("reason", "Reason must be 10-1000 characters");
  const ip = clientIp(req.headers);
  await enforceRateLimit(`takedown:ip:${ip}:hour`, 5, 3600);
  await enforceRateLimit(`takedown:ip:${ip}:day`, 20, 86400);
  if (!(await verifyTurnstile(str(body, "turnstileToken"), ip))) throw new ApiError(403, "captcha_failed", "Captcha failed");
  await enforceRateLimit(`takedown:email:${email}:min`, 1, 60);
  await enforceRateLimit(`takedown:email:${email}:hour`, 5, 3600);
  const client = await clientInfo(req.headers, body.deviceId);
  await requestTakedown({ phone, email, reason }, client, pickLocale(body.locale));
  return ok({ sent: true }, 202);
});
