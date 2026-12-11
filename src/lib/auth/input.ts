import { invalid, str } from "@/lib/api-route";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function emailInput(body: Record<string, unknown>): string {
  const email = str(body, "email").toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) throw invalid("email", "Invalid email address");
  return email;
}

export function passwordInput(body: Record<string, unknown>, strict: boolean): string {
  const v = body.password;
  const password = typeof v === "string" ? v : "";
  if (!password || password.length > 128 || (strict && password.length < 8)) {
    throw invalid("password", strict ? "Password must be 8-128 characters" : "Password is required");
  }
  return password;
}

export function displayNameInput(body: Record<string, unknown>): string {
  const name = str(body, "display_name").replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 40) throw invalid("display_name", "Display name must be 2-40 characters");
  return name;
}

export function safeNext(next: string | undefined, fallback = "/"): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
}
