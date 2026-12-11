import { clientInfo, clientIp } from "@/lib/client-info";
import { getCurrentUser } from "@/lib/auth/session";
import { createComment } from "@/lib/comments";
import { json, readJson } from "@/lib/http";
import { parsePhone } from "@/lib/phone";
import { rateLimit } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";

export const dynamic = "force-dynamic";

const STATUS = { invalid_username: 400, invalid_content: 400, invalid_category: 400, invalid_detail: 400, phone_locked: 410 } as const;

export async function POST(request: Request) {
  const body = await readJson(request);
  if (!body) return json({ error: "invalid_request" }, 400);
  const phone = typeof body.phone === "string" ? parsePhone(body.phone) : null;
  if (!phone) return json({ error: "invalid_phone" }, 400);
  const ip = clientIp(request.headers);
  const allowed = (await rateLimit(`comment:10m:${ip}`, 5, 600)) && (await rateLimit(`comment:1d:${ip}`, 30, 86400));
  if (!allowed) return json({ error: "rate_limited" }, 429);
  if (!(await verifyTurnstile(typeof body.turnstileToken === "string" ? body.turnstileToken : "", ip))) {
    return json({ error: "captcha_failed" }, 403);
  }
  const client = await clientInfo(request.headers, body.deviceId);
  const user = await getCurrentUser();
  const result = await createComment(
    {
      phone,
      username: user ? user.displayName : typeof body.username === "string" ? body.username : "",
      category: typeof body.category === "string" ? body.category : "",
      categoryDetail: body.categoryDetail,
      content: typeof body.content === "string" ? body.content : "",
      userId: user?.id ?? null,
      anonymous: body.anonymous === true,
    },
    client,
  );
  if (!result.ok) return json({ error: result.error }, STATUS[result.error]);
  return json({ id: result.commentId, slug: phone.slug }, 201);
}
