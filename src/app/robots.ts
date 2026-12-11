import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: ["*", "Google-Extended"], allow: "/", disallow: ["/api/", "/tim", "/en/tim"] }],
    sitemap: siteUrl("/sitemap.xml"),
  };
}
