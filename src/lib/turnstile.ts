import { env } from "cloudflare:workers";

const TEST_SITE_KEY = "1x00000000000000000000AA";
const TEST_SECRET_KEY = "1x0000000000000000000000000000000AA";

function secretKey(): string | null {
  const secret = (env as { TURNSTILE_SECRET_KEY?: string }).TURNSTILE_SECRET_KEY;
  if (secret) return secret;
  return env.TURNSTILE_SITE_KEY === TEST_SITE_KEY ? TEST_SECRET_KEY : null;
}

export async function verifyTurnstile(token: string, ip: string): Promise<boolean> {
  const secret = secretKey();
  if (!secret || !token || token.length > 2048) return false;
  const body = new FormData();
  body.append("secret", secret);
  body.append("response", token);
  if (ip) body.append("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}
