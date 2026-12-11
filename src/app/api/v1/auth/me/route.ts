import { authenticate } from "@/lib/auth/session";
import { publicUser } from "@/lib/auth/user";
import { ok, route } from "@/lib/http";

export const GET = route(async (req) => {
  const { user } = await authenticate(req, { apiKey: "allow" });
  return ok(publicUser(user));
});
