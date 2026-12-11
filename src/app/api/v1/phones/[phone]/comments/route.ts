import { ApiError, ok, readBody, route, str } from "@/lib/http";
import { phoneParam } from "@/lib/api-phone";
import { enforceRateLimit } from "@/lib/rate-limit";
import { authenticate } from "@/lib/auth/session";
import { clientInfo } from "@/lib/client-info";
import { createComment } from "@/lib/comments";
import { phonePath } from "@/lib/phone";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

const MESSAGES = {
  invalid_username: "Account display name is not allowed",
  invalid_content: "content must be 5-2000 characters",
  invalid_category: "Unknown or inactive category",
  invalid_detail: "category_detail must be 2-80 characters for this category",
  phone_locked: "This number no longer accepts comments",
} as const;

export const POST = route<{ params: Promise<{ phone: string }> }>(async (req, { params }) => {
  const { user, apiKeyId } = await authenticate(req, { apiKey: "only" });
  await enforceRateLimit(`api:comment:key:${apiKeyId}:min`, 10, 60);
  await enforceRateLimit(`api:comment:key:${apiKeyId}:day`, 200, 86400);
  const phone = phoneParam((await params).phone);
  const body = await readBody(req);
  const result = await createComment(
    {
      phone,
      username: user.displayName,
      category: str(body, "category"),
      categoryDetail: body.category_detail,
      content: typeof body.content === "string" ? body.content : "",
      userId: user.id,
      apiKeyId,
    },
    await clientInfo(req.headers, null),
  );
  if (!result.ok) throw new ApiError(result.error === "phone_locked" ? 410 : 400, result.error, MESSAGES[result.error]);
  return ok({ id: result.commentId, url: siteUrl(phonePath(phone)) }, 201);
});
