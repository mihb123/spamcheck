export type Metrics = Record<string, number | null>;
export type SeriesPoint = { day: string; m: Metrics };
export type Agg = "last" | "sum" | "ctr" | "position";
export type Fmt = "int" | "pct" | "ms" | "dec" | "cls" | "score";
export type Kpi = { key: string; agg: Agg; better: "up" | "down" | null; fmt: Fmt };
export type Group = { id: "index" | "gsc" | "crawl" | "speed" | "audit"; kpis: Kpi[] };

const k = (key: string, agg: Agg, better: Kpi["better"], fmt: Fmt = "int"): Kpi => ({ key, agg, better, fmt });

export const GROUPS: Group[] = [
  {
    id: "gsc",
    kpis: [
      k("gsc.clicks", "sum", "up"),
      k("gsc.impressions", "sum", "up"),
      k("gsc.ctr", "ctr", "up", "pct"),
      k("gsc.position", "position", "down", "dec"),
      k("gsc.indexed", "last", "up"),
    ],
  },
  {
    id: "index",
    kpis: [
      k("index.indexable", "last", "up"),
      k("index.sitemap_urls", "last", "up"),
      k("index.comments", "last", "up"),
      k("index.thin", "last", null),
      k("index.blocked", "last", null),
    ],
  },
  {
    id: "crawl",
    kpis: [
      k("crawl.google", "sum", "up"),
      k("crawl.bing", "sum", "up"),
      k("crawl.coccoc", "sum", "up"),
      k("crawl.ai", "sum", null),
      k("crawl.errors", "sum", "down"),
    ],
  },
  {
    id: "speed",
    kpis: [
      k("psi.mobile.performance", "last", "up", "score"),
      k("psi.mobile.seo", "last", "up", "score"),
      k("psi.desktop.performance", "last", "up", "score"),
      k("psi.mobile.lcp_ms", "last", "down", "ms"),
      k("psi.mobile.cls", "last", "down", "cls"),
      k("crux.lcp_ms", "last", "down", "ms"),
      k("crux.inp_ms", "last", "down", "ms"),
    ],
  },
  {
    id: "audit",
    kpis: [
      k("audit.issues", "last", "down"),
      k("audit.errors", "last", "down"),
      k("audit.clean", "last", "up"),
      k("audit.avg_ms", "last", "down", "ms"),
    ],
  },
];

export const ALL_KPIS = GROUPS.flatMap((g) => g.kpis);

export function findKpi(key: string | undefined): Kpi {
  return ALL_KPIS.find((x) => x.key === key) ?? ALL_KPIS[0];
}

const val = (p: SeriesPoint, key: string) => p.m[key] ?? null;

export function aggregate(points: SeriesPoint[], kpi: Kpi): number | null {
  if (kpi.agg === "last") {
    for (let i = points.length - 1; i >= 0; i--) {
      const v = val(points[i], kpi.key);
      if (v != null) return v;
    }
    return null;
  }
  if (kpi.agg === "sum") {
    const vs = points.map((p) => val(p, kpi.key)).filter((v): v is number => v != null);
    return vs.length ? vs.reduce((a, b) => a + b, 0) : null;
  }
  const rows = points.filter((p) => val(p, "gsc.impressions") != null);
  const impressions = rows.reduce((s, p) => s + (val(p, "gsc.impressions") ?? 0), 0);
  if (!impressions) return null;
  if (kpi.agg === "ctr") return (rows.reduce((s, p) => s + (val(p, "gsc.clicks") ?? 0), 0) / impressions) * 100;
  return rows.reduce((s, p) => s + (val(p, "gsc.position") ?? 0) * (val(p, "gsc.impressions") ?? 0), 0) / impressions;
}

export function chartBaseline(points: SeriesPoint[], kpi: Kpi): number | null {
  if (kpi.agg !== "sum") return aggregate(points, kpi);
  const vs = points.map((p) => val(p, kpi.key)).filter((v): v is number => v != null);
  return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
}

export type Tone = "good" | "bad" | "neutral";

export function compare(cur: number | null, base: number | null, better: Kpi["better"]) {
  if (cur == null || base == null) return null;
  const diff = cur - base;
  const pct = base === 0 ? null : (diff / Math.abs(base)) * 100;
  const tone: Tone = !better || Math.abs(diff) < 1e-9 ? "neutral" : (diff > 0) === (better === "up") ? "good" : "bad";
  return { diff, pct, tone };
}

export function formatter(locale: string) {
  const loc = locale === "vi" ? "vi-VN" : "en-US";
  const int = new Intl.NumberFormat(loc, { maximumFractionDigits: 0 });
  const dec = new Intl.NumberFormat(loc, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const cls = new Intl.NumberFormat(loc, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const pct = new Intl.NumberFormat(loc, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (v: number | null, fmt: Fmt = "int", signed = false): string => {
    if (v == null) return "—";
    const sign = signed && v > 0 ? "+" : "";
    switch (fmt) {
      case "pct":
        return `${sign}${pct.format(v)}%`;
      case "ms":
        return Math.abs(v) >= 1000 ? `${sign}${dec.format(v / 1000)} s` : `${sign}${int.format(v)} ms`;
      case "dec":
        return `${sign}${dec.format(v)}`;
      case "cls":
        return `${sign}${cls.format(v)}`;
      default:
        return `${sign}${int.format(v)}`;
    }
  };
}
