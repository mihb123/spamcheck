import { env } from "cloudflare:workers";
import { getPathname } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";

export function siteUrl(path = "/"): string {
  const base = env.SITE_URL.replace(/\/+$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export function localeUrl(href: string, locale: Locale): string {
  return siteUrl(getPathname({ href, locale }));
}

export function alternates(href: string, locale: Locale) {
  const languages: Record<string, string> = {};
  for (const l of routing.locales) languages[l] = localeUrl(href, l);
  languages["x-default"] = localeUrl(href, routing.defaultLocale);
  return { canonical: localeUrl(href, locale), languages };
}
