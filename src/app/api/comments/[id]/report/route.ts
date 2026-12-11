import { getCurrentUser } from "@/lib/auth/session";
import { clientInfo, clientIp } from "@/lib/client-info";
import { json, readJson } from "@/lib/http";
import { reportComment } from "@/lib/moderation";
import { rateLimit } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const commentId = /^\d{1,12}$/.test(id) ? Number(id) : 0;
  const body = await readJson(request);
  if (!commentId || !body) return json({ error: "invalid_request" }, 400);
  const ip = clientIp(request.headers);
  const allowed = (await rateLimit(`report:10m:${ip}`, 10, 600)) && (await rateLimit(`report:1d:${ip}`, 50, 86400));
  if (!allowed) return json({ error: "rate_limited" }, 429);
  if (!(await verifyTurnstile(typeof body.turnstileToken === "string" ? body.turnstileToken : "", ip))) {
    return json({ error: "captcha_failed" }, 403);
  }
  const client = await clientInfo(request.headers, body.deviceId);
  const user = await getCurrentUser();
  const result = await reportComment(commentId, body.reason, client, user?.id ?? null);
  if (!result.ok) return json({ error: result.error }, 404);
  return json({ reported: true });
}
