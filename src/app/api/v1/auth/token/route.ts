import { verifyDpopProof } from "@/lib/auth/dpop";
import { enforceRateLimit } from "@/lib/rate-limit";
import { authResponse, readRefreshCookie, rotateSession } from "@/lib/auth/session";
import { clientIp } from "@/lib/client-info";
import { route } from "@/lib/http";

export const POST = route(async (req) => {
  await enforceRateLimit(`token:ip:${clientIp(req.headers)}`, 60, 60);
  const jkt = await verifyDpopProof(req);
  const s = await rotateSession(req, readRefreshCookie(req), jkt);
  return authResponse(s, s.user);
});
