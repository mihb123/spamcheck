import { env } from "cloudflare:workers";
import { createTranslator } from "next-intl";
import en from "../../messages/en.json";
import vi from "../../messages/vi.json";
import { routing, type Locale } from "@/i18n/routing";
import { siteUrl } from "@/lib/site";

export function pickLocale(v: unknown): Locale {
  return routing.locales.find((l) => l === v) ?? routing.defaultLocale;
}

function isLocalSite(host: string): boolean {
  return host === "localhost" || host.startsWith("127.") || host === "[::1]";
}

export async function sendOtpEmail(
  to: string,
  code: string,
  locale: Locale,
  minutes: number,
  kind: "account" | "takedown" = "account",
): Promise<void> {
  const host = new URL(siteUrl()).hostname;
  if (isLocalSite(host) || !env.EMAIL) {
    console.log(`[otp${kind === "takedown" ? ":takedown" : ""}] ${to}: ${code}`);
    return;
  }
  const t = createTranslator({ locale, messages: locale === "en" ? en : vi, namespace: "Email" });
  await env.EMAIL.send({
    from: { name: "spamcheck", email: `noreply@${host}` },
    to,
    subject: t(kind === "takedown" ? "takedownSubject" : "otpSubject", { code }),
    text: t(kind === "takedown" ? "takedownBody" : "otpBody", { code, minutes, site: siteUrl() }),
  });
}

export async function sendPasswordEmail(to: string, password: string, locale: Locale): Promise<void> {
  const host = new URL(siteUrl()).hostname;
  if (isLocalSite(host) || !env.EMAIL) {
    console.log(`[password] ${to}: ${password}`);
    return;
  }
  const t = createTranslator({ locale, messages: locale === "en" ? en : vi, namespace: "Email" });
  await env.EMAIL.send({
    from: { name: "spamcheck", email: `noreply@${host}` },
    to,
    subject: t("passwordSubject"),
    text: t("passwordBody", { email: to, password, site: siteUrl() }),
  });
}
