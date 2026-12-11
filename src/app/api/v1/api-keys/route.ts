import { createApiKey, listApiKeys } from "@/lib/auth/api-keys";
import { rateLimit } from "@/lib/auth/rate-limit";
import { authenticate } from "@/lib/auth/session";
import { ApiError, invalid, json, readBody, route, str } from "@/lib/api-route";

export const GET = route(async (req) => {
  const { user } = await authenticate(req, { apiKey: "deny" });
  return json(await listApiKeys(user.id));
});

export const POST = route(async (req) => {
  const { user } = await authenticate(req, { apiKey: "deny" });
  if (!user.emailVerified) throw new ApiError(403, "email_unverified", "Verify your email before creating API keys");
  await rateLimit(`api-key-create:user:${user.id}`, 10, 3600);
  const name = str(await readBody(req), "name");
  if (!name || name.length > 60) throw invalid("name", "Name must be 1-60 characters");
  return json(await createApiKey(user.id, name), 201);
});
