import { verifyDpopProof } from "@/lib/auth/dpop";
import { upsertGoogleUser, verifyGoogleCredential } from "@/lib/auth/google";
import { enforceRateLimit } from "@/lib/rate-limit";
import { authResponse, createSession } from "@/lib/auth/session";
import { toAuthUser } from "@/lib/auth/user";
import { pickLocale, sendPasswordEmail } from "@/lib/email";
import { clientIp } from "@/lib/client-info";
import { ApiError, invalid, readBody, route } from "@/lib/http";

export const POST = route(async (req) => {
  await enforceRateLimit(`google:ip:${clientIp(req.headers)}`, 20, 300);
  const body = await readBody(req);
  const credential = typeof body.credential === "string" ? body.credential : "";
  if (!credential || credential.length > 4096) throw invalid("credential", "Google credential is required");
  const jkt = await verifyDpopProof(req);
  const { user, created, password } = await upsertGoogleUser(await verifyGoogleCredential(credential, jkt));
  if (user.status !== "active") throw new ApiError(403, "account_disabled", "Account is disabled");
  if (password) await sendPasswordEmail(user.email, password, pickLocale(body.locale)).catch((err) => console.error("send password", err));
  return authResponse(await createSession(req, user.id, jkt), toAuthUser(user), created ? 201 : 200);
});
