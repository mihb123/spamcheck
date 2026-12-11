import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/auth/crypto";
import { verifyDpopProof } from "@/lib/auth/dpop";
import { emailInput, passwordInput } from "@/lib/auth/input";
import { enforceRateLimit } from "@/lib/rate-limit";
import { authResponse, createSession } from "@/lib/auth/session";
import { toAuthUser, type UserRow } from "@/lib/auth/user";
import { clientIp } from "@/lib/client-info";
import { ApiError, readBody, route } from "@/lib/http";

export const POST = route(async (req) => {
  await enforceRateLimit(`login:ip:${clientIp(req.headers)}`, 10, 300);
  const body = await readBody(req);
  const email = emailInput(body);
  const password = passwordInput(body, false);
  await enforceRateLimit(`login:email:${email}`, 10, 900);
  const jkt = await verifyDpopProof(req);
  const row = await db()
    .prepare("SELECT id, email, display_name, avatar_url, email_verified_at, status, password_hash FROM users WHERE email = ?")
    .bind(email)
    .first<UserRow & { password_hash: string }>();
  const ok = await verifyPassword(password, row?.password_hash || null);
  if (!row || !ok) throw new ApiError(401, "invalid_credentials", "Wrong email or password");
  if (row.status !== "active") throw new ApiError(403, "account_disabled", "Account is disabled");
  return authResponse(await createSession(req, row.id, jkt), toAuthUser(row));
});
