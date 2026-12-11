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

function senderAddress(host: string): string {
  return `noreply@${env.EMAIL_DOMAIN?.trim() || host}`;
}

export async function sendOtpEmail(
  to: string,
  code: string,
  locale: Locale,
  minutes: number,
  kind: "account" | "takedown" | "reset" = "account",
): Promise<void> {
  const host = new URL(siteUrl()).hostname;
  if (isLocalSite(host) || !env.EMAIL) {
    console.log(`[otp${kind === "account" ? "" : `:${kind}`}] ${to}: ${code}`);
    return;
  }
  const t = createTranslator({ locale, messages: locale === "en" ? en : vi, namespace: "Email" });
  const key = kind === "account" ? "otp" : kind;
  await env.EMAIL.send({
    from: { name: "spamcheck", email: senderAddress(host) },
    to,
    subject: t(`${key}Subject`, { code }),
    text: t(`${key}Body`, { code, minutes, site: siteUrl() }),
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
    from: { name: "spamcheck", email: senderAddress(host) },
    to,
    subject: t("passwordSubject"),
    text: t("passwordBody", { email: to, password, site: siteUrl() }),
  });
}
