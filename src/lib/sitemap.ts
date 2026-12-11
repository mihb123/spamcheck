import { routing, type Locale } from "@/i18n/routing";
import { localeUrl } from "@/lib/site";

export type SitemapEntry = { href: string; lastmod?: number; locales?: readonly Locale[] };

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function xmlResponse(body: string): Response {
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n${body}`, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}

export function sitemapIndex(urls: string[]): string {
  const items = urls.map((u) => `<sitemap><loc>${esc(u)}</loc></sitemap>`).join("\n");
  return `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</sitemapindex>`;
}

export function urlset(entries: SitemapEntry[]): string {
  const items = entries.flatMap((e) => {
    const locales = e.locales ?? routing.locales;
    const links = locales.length > 1
      ? [
          ...locales.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${esc(localeUrl(e.href, l))}"/>`),
          locales.includes(routing.defaultLocale) ? `<xhtml:link rel="alternate" hreflang="x-default" href="${esc(localeUrl(e.href, routing.defaultLocale))}"/>` : "",
        ].join("")
      : "";
    const lastmod = e.lastmod ? `<lastmod>${new Date(e.lastmod * 1000).toISOString()}</lastmod>` : "";
    return locales.map((l) => `<url><loc>${esc(localeUrl(e.href, l))}</loc>${lastmod}${links}</url>`);
  });
  return `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${items.join("\n")}\n</urlset>`;
}

export type ArticleEntry = { slug: string; locale: Locale; updated_at: number; alt_locale: Locale | null; alt_slug: string | null };

export function articleUrlset(rows: ArticleEntry[]): string {
  const items = rows.map((r) => {
    const loc = localeUrl(`/bai-viet/${r.slug}`, r.locale);
    const links = r.alt_locale && r.alt_slug
      ? [
          `<xhtml:link rel="alternate" hreflang="${r.locale}" href="${esc(loc)}"/>`,
          `<xhtml:link rel="alternate" hreflang="${r.alt_locale}" href="${esc(localeUrl(`/bai-viet/${r.alt_slug}`, r.alt_locale))}"/>`,
        ].join("")
      : "";
    return `<url><loc>${esc(loc)}</loc><lastmod>${new Date(r.updated_at * 1000).toISOString()}</lastmod>${links}</url>`;
  });
  return `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${items.join("\n")}\n</urlset>`;
}
