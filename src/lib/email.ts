import { env } from "cloudflare:workers";
import { createTranslator } from "next-intl";
import en from "../../messages/en.json";
import vi from "../../messages/vi.json";
import { routing, type Locale } from "@/i18n/routing";
import { localeUrl, siteUrl } from "@/lib/site";

const C = {
  page: "#f3f3f3",
  card: "#ffffff",
  subtle: "#f9f9f9",
  border: "#ececec",
  fg: "#0d0d0d",
  muted: "#5d5d5d",
  faint: "#8f8f8f",
  accent: "#181818",
  accentFg: "#ffffff",
};
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";

type Kind = "account" | "takedown" | "reset";

export function pickLocale(v: unknown): Locale {
  return routing.locales.find((l) => l === v) ?? routing.defaultLocale;
}

function isLocalSite(host: string): boolean {
  return host === "localhost" || host.startsWith("127.") || host === "[::1]";
}

function senderAddress(host: string): string {
  return `noreply@${env.EMAIL_DOMAIN?.trim() || host}`;
}

function translator(locale: Locale) {
  return createTranslator({ locale, messages: locale === "en" ? en : vi, namespace: "Email" });
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function p(text: string, color = C.muted, size = 15, margin = "0 0 16px"): string {
  return `<p style="margin:${margin};font-size:${size}px;line-height:1.6;color:${color};">${esc(text)}</p>`;
}

function layout(opts: { locale: Locale; preheader: string; title: string; body: string; footer: string; tagline: string }): string {
  const home = siteUrl();
  const host = new URL(home).host;
  return `<!DOCTYPE html>
<html lang="${opts.locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(opts.title)}</title>
</head>
<body style="margin:0;padding:0;background:${C.page};font-family:${FONT};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${esc(opts.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.page};">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;">
<tr><td style="padding:0 4px 16px;">
<a href="${esc(home)}" style="font-size:18px;font-weight:700;letter-spacing:-0.3px;color:${C.fg};text-decoration:none;">spamcheck</a>
</td></tr>
<tr><td style="background:${C.card};border:1px solid ${C.border};border-radius:12px;padding:32px 28px;">
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;font-weight:700;color:${C.fg};">${esc(opts.title)}</h1>
${opts.body}
</td></tr>
<tr><td style="padding:20px 4px 0;font-size:12px;line-height:1.6;color:${C.faint};">
${esc(opts.footer)}<br>${esc(opts.tagline)} <a href="${esc(home)}" style="color:${C.muted};text-decoration:underline;">${esc(host)}</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

async function deliver(to: string, subject: string, html: string, text: string, tag: string, debug: string) {
  const host = new URL(siteUrl()).hostname;
  if (isLocalSite(host) || !env.EMAIL) {
    console.log(`[${tag}] ${to}: ${debug}`);
    return;
  }
  await env.EMAIL.send({
    from: { name: "spamcheck", email: senderAddress(host) },
    to,
    subject,
    html,
    text,
  });
}

export async function sendOtpEmail(to: string, code: string, locale: Locale, minutes: number, kind: Kind = "account"): Promise<void> {
  const t = translator(locale);
  const key = kind === "account" ? "otp" : kind;
  const title = t(`${key}Title`);
  const intro = t(`${key}Intro`);
  const expires = t("codeExpires", { minutes });
  const ignore = t(`${key}Ignore`);
  const body = [
    p(intro, C.muted, 15, "0 0 24px"),
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;">
<tr><td align="center" style="background:${C.subtle};border:1px solid ${C.border};border-radius:10px;padding:20px 12px;">
<div style="font-size:12px;line-height:1.4;text-transform:uppercase;letter-spacing:1px;color:${C.faint};margin:0 0 8px;">${esc(t("codeLabel"))}</div>
<div style="font-family:${MONO};font-size:34px;line-height:1.2;font-weight:700;letter-spacing:8px;color:${C.fg};">${esc(code)}</div>
</td></tr>
</table>`,
    p(expires, C.muted, 14, "0 0 24px"),
    `<div style="border-top:1px solid ${C.border};padding-top:16px;">${p(ignore, C.faint, 13, "0")}</div>`,
  ].join("\n");
  const html = layout({ locale, preheader: `${code} · ${expires}`, title, body, footer: t("footer"), tagline: t("tagline") });
  const text = [title, "", intro, "", `${t("codeLabel")}: ${code}`, expires, "", ignore, "", "—", t("footer"), siteUrl()].join("\n");
  await deliver(to, t(`${key}Subject`, { code }), html, text, kind === "account" ? "otp" : `otp:${kind}`, code);
}

export async function sendPasswordEmail(to: string, password: string, locale: Locale): Promise<void> {
  const t = translator(locale);
  const signInUrl = localeUrl("/dang-nhap", locale);
  const title = t("passwordTitle");
  const intro = t("passwordIntro");
  const row = (label: string, value: string, mono: boolean) =>
    `<tr><td style="padding:6px 0;font-size:13px;color:${C.faint};width:96px;vertical-align:top;">${esc(label)}</td><td style="padding:6px 0;font-size:15px;color:${C.fg};word-break:break-all;${mono ? `font-family:${MONO};font-weight:700;letter-spacing:0.5px;` : ""}">${esc(value)}</td></tr>`;
  const body = [
    p(intro, C.muted, 15, "0 0 24px"),
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;background:${C.subtle};border:1px solid ${C.border};border-radius:10px;">
<tr><td style="padding:14px 18px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${row(t("emailLabel"), to, false)}
${row(t("passwordLabel"), password, true)}
</table>
</td></tr>
</table>`,
    p(t("passwordNote"), C.muted, 14, "0 0 24px"),
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-radius:8px;background:${C.accent};">
<a href="${esc(signInUrl)}" style="display:inline-block;padding:12px 24px;font-size:15px;font-weight:600;color:${C.accentFg};text-decoration:none;border-radius:8px;">${esc(t("signIn"))}</a>
</td></tr></table>`,
  ].join("\n");
  const html = layout({ locale, preheader: intro, title, body, footer: t("footer"), tagline: t("tagline") });
  const text = [
    title,
    "",
    intro,
    "",
    `${t("emailLabel")}: ${to}`,
    `${t("passwordLabel")}: ${password}`,
    "",
    t("passwordNote"),
    `${t("signIn")}: ${signInUrl}`,
    "",
    "—",
    t("footer"),
  ].join("\n");
  await deliver(to, t("passwordSubject"), html, text, "password", password);
}
