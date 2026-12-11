import { clearRefreshCookie, readRefreshCookie, revokeSession } from "@/lib/auth/session";
import { noContent, route } from "@/lib/api-route";

export const POST = route(async (req) => {
  await revokeSession(readRefreshCookie(req));
  return noContent({ "set-cookie": clearRefreshCookie() });
});
