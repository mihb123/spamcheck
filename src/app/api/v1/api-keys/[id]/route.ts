import { revokeApiKey } from "@/lib/auth/api-keys";
import { authenticate } from "@/lib/auth/session";
import { invalid, noContent, route } from "@/lib/api-route";

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const { user } = await authenticate(req, { apiKey: "deny" });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) throw invalid("id", "Invalid API key id");
  await revokeApiKey(user.id, id);
  return noContent();
});
