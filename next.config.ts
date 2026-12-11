import type { NextConfig } from "next";

const PHONE = ":phone(0\\d{6,14}|1[89]00\\d{4,6}|\\+\\d{6,16})";
const PUBLIC_PAGE = "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400";
const LIST_PAGE = "public, max-age=0, s-maxage=300, stale-while-revalidate=3600";

const cached = (paths: string[], value: string) =>
  paths.flatMap((p) => [p, p === "/" ? "/en" : `/en${p}`]).map((source) => ({ source, headers: [{ key: "Cache-Control", value }] }));

const nextConfig: NextConfig = {
  htmlLimitedBots: /.*/,
  async headers() {
    return [
      ...cached([`/${PHONE}`], PUBLIC_PAGE),
      ...cached(["/", "/moi-nhat", "/bao-nhieu-nhat", "/loai", "/loai/:category", "/dau-so", "/dau-so/:prefix", "/bai-viet", "/bai-viet/:slug"], LIST_PAGE),
    ];
  },
};

export default nextConfig;
