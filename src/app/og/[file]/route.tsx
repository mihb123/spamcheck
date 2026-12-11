import { ImageResponse } from "next/og";
import { getTranslations } from "next-intl/server";
import { hasLocale } from "next-intl";
import { routing, type Locale } from "@/i18n/routing";
import { getCatalog } from "@/lib/call-types";
import { parseCategoryCounts, riskLevel, sortedCategories, typeIndex, typeName, type RiskLevel } from "@/lib/categories";
import { phoneFromSlug } from "@/lib/phone";
import { getPhoneRow } from "@/lib/phones";
import { darkPalette as color } from "@/lib/palette";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

const fonts = new Map<string, Promise<ArrayBuffer | null>>();

function loadFont(text: string): Promise<ArrayBuffer | null> {
  const key = [...new Set(text)].toSorted().join("");
  let p = fonts.get(key);
  if (!p) {
    p = (async () => {
      try {
        const css = await (
          await fetch(`https://fonts.googleapis.com/css2?family=Inter:wght@700&text=${encodeURIComponent(key)}`)
        ).text();
        const src = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
        if (!src) return null;
        const res = await fetch(src);
        return res.ok ? await res.arrayBuffer() : null;
      } catch {
        return null;
      }
    })();
    if (fonts.size > 200) fonts.clear();
    fonts.set(key, p);
  }
  return p;
}

const PALETTE: Record<RiskLevel, string> = {
  none: color["fg-subtle"],
  low: color["risk-low"],
  medium: color["risk-medium"],
  high: color["risk-high"],
};

const IMAGE_HEADERS = { "cache-control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" };

async function siteImage(locale: Locale) {
  const t = await getTranslations({ locale, namespace: "Metadata" });
  const host = new URL(siteUrl()).host;
  const font = await loadFont(`SpamCheck${t("title")}${t("description")}${host}`);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: color.bg,
          color: color.fg,
          fontFamily: font ? "Inter" : undefined,
        }}
      >
        <div style={{ display: "flex", fontSize: 36, color: color["fg-muted"] }}>SpamCheck</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div style={{ display: "flex", fontSize: 80, letterSpacing: -2, lineHeight: 1.1 }}>{t("title")}</div>
          <div style={{ display: "flex", fontSize: 34, lineHeight: 1.35, color: color["fg-muted"] }}>{t("description")}</div>
        </div>
        <div style={{ display: "flex", fontSize: 30, color: color["fg-subtle"] }}>{host}</div>
      </div>
    ),
    { width: 1200, height: 630, fonts: font ? [{ name: "Inter", data: font, weight: 700, style: "normal" }] : undefined, headers: IMAGE_HEADERS },
  );
}

export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const l = new URL(request.url).searchParams.get("l");
  const locale = hasLocale(routing.locales, l) ? l : routing.defaultLocale;
  if (file === "site.png") return siteImage(locale);
  const phone = file.endsWith(".png") ? phoneFromSlug(file.slice(0, -4)) : null;
  if (!phone) return new Response("not found", { status: 404 });
  const row = await getPhoneRow(phone.e164);
  const active = !row || row.status === "active";
  const t = await getTranslations({ locale, namespace: "Seo" });
  const index = typeIndex(await getCatalog());
  const tr = await getTranslations({ locale, namespace: "Risk" });
  const comments = active ? (row?.comment_count ?? 0) : 0;
  const score = row?.risk_score ?? 0;
  const level = riskLevel(score, comments);
  const cats = sortedCategories(parseCategoryCounts(active ? row?.category_counts : "{}"), index)
    .slice(0, 3)
    .map(([c]) => typeName(index, c, locale));
  const lines = [
    phone.display,
    tr(level),
    comments ? t("ogReports", { count: row?.report_count ?? 0 }) : "",
    comments ? t("ogRisk", { score }) : "",
    cats.join(" · "),
    "SpamCheck",
  ];
  const font = await loadFont(lines.join(""));
  const accent = PALETTE[level];
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: color.bg,
          color: color.fg,
          fontFamily: font ? "Inter" : undefined,
        }}
      >
        <div style={{ display: "flex", fontSize: 36, color: color["fg-muted"] }}>SpamCheck</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ display: "flex", fontSize: 104, letterSpacing: -2 }}>{phone.display}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 40 }}>
            <div style={{ display: "flex", width: 24, height: 24, borderRadius: 12, background: accent }} />
            <div style={{ display: "flex", color: accent }}>{tr(level)}</div>
            {comments > 0 && <div style={{ display: "flex", color: color["fg-muted"] }}>· {t("ogReports", { count: row?.report_count ?? 0 })}</div>}
          </div>
          {cats.length > 0 && <div style={{ display: "flex", fontSize: 36, color: color["fg-muted"] }}>{cats.join(" · ")}</div>}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", fontSize: 32, color: color["fg-subtle"] }}>
          <div style={{ display: "flex" }}>{comments ? t("ogRisk", { score }) : ""}</div>
          <div style={{ display: "flex", width: 240, height: 16, borderRadius: 8, background: color.border }}>
            <div style={{ display: "flex", width: `${Math.max(4, score)}%`, height: 16, borderRadius: 8, background: accent }} />
          </div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      fonts: font ? [{ name: "Inter", data: font, weight: 700, style: "normal" }] : undefined,
      headers: IMAGE_HEADERS,
    },
  );
}
