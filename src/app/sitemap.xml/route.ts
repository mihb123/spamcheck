import { sitemapChunkCount } from "@/lib/phones";
import { siteUrl } from "@/lib/site";
import { sitemapIndex, xmlResponse } from "@/lib/sitemap";

export const dynamic = "force-dynamic";

export async function GET() {
  const chunks = await sitemapChunkCount();
  const urls = [siteUrl("/sitemaps/static.xml"), siteUrl("/sitemaps/articles.xml")];
  for (let i = 1; i <= chunks; i++) urls.push(siteUrl(`/sitemaps/phones-${i}.xml`));
  return xmlResponse(sitemapIndex(urls));
}
