import { getCatalog } from "@/lib/call-types";
import { phoneFromE164, phonePath } from "@/lib/phone";
import { sitemapChunkCount, sitemapPhones } from "@/lib/phones";
import { articleUrlset, urlset, xmlResponse, type SitemapEntry } from "@/lib/sitemap";
import { sitemapArticles } from "@/lib/articles";

export const dynamic = "force-dynamic";

const STATIC_PATHS = ["/", "/moi-nhat", "/bao-nhieu-nhat", "/loai", "/dau-so", "/bai-viet", "/gioi-thieu", "/dieu-khoan", "/yeu-cau-go-so"];

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (file === "static.xml") {
    const entries: SitemapEntry[] = [
      ...STATIC_PATHS.map((href) => ({ href })),
      ...(await getCatalog()).types.filter((c) => c.active).map((c) => ({ href: `/loai/${c.slug}` })),
    ];
    return xmlResponse(urlset(entries));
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
