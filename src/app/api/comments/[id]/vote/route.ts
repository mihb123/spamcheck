import { clientInfo, clientIp } from "@/lib/client-info";
import { voteComment } from "@/lib/comments";
import { json, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const commentId = /^\d{1,12}$/.test(id) ? Number(id) : 0;
  const body = await readJson(request);
  if (!commentId || !body) return json({ error: "invalid_request" }, 400);
  if (!(await rateLimit(`vote:10m:${clientIp(request.headers)}`, 60, 600))) return json({ error: "rate_limited" }, 429);
  const client = await clientInfo(request.headers, body.deviceId);
  const result = await voteComment(commentId, typeof body.value === "number" ? body.value : NaN, client);
  if (!result.ok) return json({ error: result.error }, result.error === "not_found" ? 404 : 400);
  return json({ helpful: result.helpful, unhelpful: result.unhelpful, value: result.value });
}
