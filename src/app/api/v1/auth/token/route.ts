import { verifyDpopProof } from "@/lib/auth/dpop";
import { rateLimit } from "@/lib/auth/rate-limit";
import { authResponse, readRefreshCookie, rotateSession } from "@/lib/auth/session";
import { clientIp, route } from "@/lib/api-route";

export const POST = route(async (req) => {
  await rateLimit(`token:ip:${clientIp(req)}`, 60, 60);
  const jkt = await verifyDpopProof(req);
  const s = await rotateSession(req, readRefreshCookie(req), jkt);
  return authResponse(s, s.user);
});
