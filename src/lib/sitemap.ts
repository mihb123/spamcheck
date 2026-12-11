import { routing } from "@/i18n/routing";
import { localeUrl } from "@/lib/site";

export type SitemapEntry = { href: string; lastmod?: number };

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
    const links = [
      ...routing.locales.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${esc(localeUrl(e.href, l))}"/>`),
      `<xhtml:link rel="alternate" hreflang="x-default" href="${esc(localeUrl(e.href, routing.defaultLocale))}"/>`,
    ].join("");
    const lastmod = e.lastmod ? `<lastmod>${new Date(e.lastmod * 1000).toISOString()}</lastmod>` : "";
    return routing.locales.map((l) => `<url><loc>${esc(localeUrl(e.href, l))}</loc>${lastmod}${links}</url>`);
  });
  return `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${items.join("\n")}\n</urlset>`;
}
