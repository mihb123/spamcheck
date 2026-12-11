import { authenticate } from "@/lib/auth/session";
import { publicUser } from "@/lib/auth/user";
import { json, route } from "@/lib/api-route";

export const GET = route(async (req) => {
  const { user } = await authenticate(req, { apiKey: "allow" });
  return json(publicUser(user));
});
