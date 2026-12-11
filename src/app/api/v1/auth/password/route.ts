import { db } from "@/lib/db";
import { hashPassword, now, verifyPassword } from "@/lib/auth/crypto";
import { enforceRateLimit } from "@/lib/rate-limit";
import { authenticate } from "@/lib/auth/session";
import { ApiError, invalid, noContent, readBody, route } from "@/lib/http";

export const POST = route(async (req) => {
  const { user, sessionId } = await authenticate(req, { apiKey: "deny" });
  await enforceRateLimit(`password-change:user:${user.id}`, 10, 900);
  const body = await readBody(req);
  const current = typeof body.current_password === "string" ? body.current_password : "";
  const next = typeof body.new_password === "string" ? body.new_password : "";
  if (next.length < 8 || next.length > 128) throw invalid("password", "Password must be 8-128 characters");
  const row = await db().prepare("SELECT password_hash FROM users WHERE id = ?").bind(user.id).first<{ password_hash: string }>();
  if (!(await verifyPassword(current, row?.password_hash || null))) {
    throw new ApiError(400, "wrong_password", "Current password is incorrect");
  }
  const t = now();
  await db().batch([
    db().prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").bind(await hashPassword(next), t, user.id),
    db()
      .prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL")
      .bind(t, user.id, sessionId ?? ""),
  ]);
  return noContent();
});
