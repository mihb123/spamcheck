import { getCatalog } from "@/lib/call-types";
import { phoneFromE164, phonePath } from "@/lib/phone";
import { categoryPhoneCounts, listPhones, prefixPhoneCounts, sitemapChunkCount, sitemapPhones } from "@/lib/phones";
import { articleUrlset, urlset, xmlResponse, type SitemapEntry } from "@/lib/sitemap";
import { listPublished, sitemapArticles } from "@/lib/articles";
import { routing } from "@/i18n/routing";

export const dynamic = "force-dynamic";

const STATIC_PATHS = ["/", "/loai", "/gioi-thieu", "/dieu-khoan", "/yeu-cau-go-so"];

async function staticEntries(): Promise<SitemapEntry[]> {
  const [latest, counts, prefixes, catalog, ...articles] = await Promise.all([
    listPhones({ kind: "latest" }, 1, 1),
    categoryPhoneCounts(),
    prefixPhoneCounts(),
    getCatalog(),
    ...routing.locales.map((l) => listPublished(l, 1, 1)),
  ]);
  const articleLocales = routing.locales.filter((_, i) => articles[i].total > 0);
  return [
    ...STATIC_PATHS.map((href) => ({ href })),
    ...(latest.items.length ? [{ href: "/moi-nhat" }, { href: "/bao-nhieu-nhat" }] : []),
    ...(prefixes.length ? [{ href: "/dau-so" }, ...prefixes.map((p) => ({ href: `/dau-so/${p.prefix}` }))] : []),
    ...(articleLocales.length ? [{ href: "/bai-viet", locales: articleLocales }] : []),
    ...catalog.types.filter((c) => c.active && counts.get(c.key)).map((c) => ({ href: `/loai/${c.slug}` })),
  ];
}

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (file === "static.xml") {
    return xmlResponse(urlset(await staticEntries()));
  }
  if (file === "articles.xml") return xmlResponse(articleUrlset(await sitemapArticles()));
  const m = file.match(/^phones-([1-9]\d{0,5})\.xml$/);
  const chunk = m ? Number(m[1]) : 0;
  if (!chunk || chunk > (await sitemapChunkCount())) return new Response("not found", { status: 404 });
  const entries: SitemapEntry[] = [];
  for (const row of await sitemapPhones(chunk)) {
    const phone = phoneFromE164(row.e164);
    if (phone) entries.push({ href: phonePath(phone), lastmod: row.updated_at });
  }
  return xmlResponse(urlset(entries));
}
