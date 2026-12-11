import { env } from "cloudflare:workers";
import { importPKCS8, SignJWT } from "jose";
import { siteUrl } from "@/lib/site";

type Secrets = { GSC_SERVICE_ACCOUNT?: string; PAGESPEED_API_KEY?: string; GSC_PROPERTY?: string };
const secrets = () => env as unknown as Secrets;

const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

let cachedToken: { value: string; exp: number; key: string } | null = null;

export function isLocalSite(): boolean {
  return /^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(siteUrl());
}

export function gscProperty(): string {
  return secrets().GSC_PROPERTY?.trim() || siteUrl("/");
}

export function pagespeedKeyConfigured(): boolean {
  return !!secrets().PAGESPEED_API_KEY?.trim();
}

export function gscConfigured(): boolean {
  return !!secrets().GSC_SERVICE_ACCOUNT?.trim();
}

export class GoogleError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function errorText(res: Response): Promise<string> {
  const body = await res.text().catch(() => "");
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } | string; error_description?: string };
    const e = parsed.error;
    return (typeof e === "object" ? e?.message : parsed.error_description ?? e) ?? `HTTP ${res.status}`;
  } catch {
    return body.slice(0, 200) || `HTTP ${res.status}`;
  }
}

async function accessToken(): Promise<string> {
  const raw = secrets().GSC_SERVICE_ACCOUNT?.trim();
  if (!raw) throw new GoogleError(0, "GSC_SERVICE_ACCOUNT chưa cấu hình");
  if (cachedToken && cachedToken.key === raw && cachedToken.exp > Date.now() + 60000) return cachedToken.value;
  let sa: { client_email?: string; private_key?: string };
  try {
    sa = JSON.parse(raw);
  } catch {
    throw new GoogleError(0, "GSC_SERVICE_ACCOUNT không phải JSON hợp lệ");
  }
  if (!sa.client_email || !sa.private_key) throw new GoogleError(0, "GSC_SERVICE_ACCOUNT thiếu client_email/private_key");
  const key = await importPKCS8(sa.private_key, "RS256");
  const assertion = await new SignJWT({ scope: SCOPE })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(sa.client_email)
    .setAudience(TOKEN_URL)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(key);
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!res.ok) throw new GoogleError(res.status, await errorText(res));
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: data.access_token, exp: Date.now() + data.expires_in * 1000, key: raw };
  return data.access_token;
}

async function gscFetch<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${await accessToken()}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new GoogleError(res.status, await errorText(res));
  return (await res.json()) as T;
}

export type GscRow = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number };

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function searchAnalytics(opts: {
  from: string;
  to: string;
  dimensions: ("date" | "query" | "page" | "country" | "device")[];
  rowLimit?: number;
}): Promise<GscRow[]> {
  const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(gscProperty())}/searchAnalytics/query`;
  const data = await gscFetch<{ rows?: GscRow[] }>(url, {
    startDate: opts.from,
    endDate: opts.to,
    dimensions: opts.dimensions,
    rowLimit: opts.rowLimit ?? 1000,
    dataState: "all",
    dimensionFilterGroups: [
      { filters: [{ dimension: "page", operator: "includingRegex", expression: `^${escapeRegex(siteUrl("/"))}` }] },
    ],
  });
  return data.rows ?? [];
}

export type Inspection = {
  verdict: string;
  coverage: string | null;
  last_crawl: string | null;
  google_canonical: string | null;
  robots: string | null;
  fetch: string | null;
};

export async function inspectUrl(url: string): Promise<Inspection> {
  const data = await gscFetch<{
    inspectionResult?: {
      indexStatusResult?: {
        verdict?: string;
        coverageState?: string;
        lastCrawlTime?: string;
        googleCanonical?: string;
        robotsTxtState?: string;
        pageFetchState?: string;
      };
    };
  }>("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", {
    inspectionUrl: url,
    siteUrl: gscProperty(),
    languageCode: "vi",
  });
  const r = data.inspectionResult?.indexStatusResult ?? {};
  return {
    verdict: r.verdict ?? "VERDICT_UNSPECIFIED",
    coverage: r.coverageState ?? null,
    last_crawl: r.lastCrawlTime ?? null,
    google_canonical: r.googleCanonical ?? null,
    robots: r.robotsTxtState ?? null,
    fetch: r.pageFetchState ?? null,
  };
}

type LhAudit = { numericValue?: number };
type CruxMetric = { percentile?: number };
type PsiResponse = {
  lighthouseResult?: {
    categories?: Record<string, { score: number | null }>;
    audits?: Record<string, LhAudit>;
  };
  loadingExperience?: { metrics?: Record<string, CruxMetric> };
  originLoadingExperience?: { metrics?: Record<string, CruxMetric> };
};

export async function pageSpeed(url: string, strategy: "mobile" | "desktop"): Promise<Record<string, number | null>> {
  const qs = new URLSearchParams({ url, strategy });
  for (const c of ["performance", "seo", "accessibility", "best-practices"]) qs.append("category", c);
  const key = secrets().PAGESPEED_API_KEY?.trim();
  if (key) qs.set("key", key);
  const res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${qs}`, {
    signal: AbortSignal.timeout(120000),
  });
  if (!res.ok) throw new GoogleError(res.status, await errorText(res));
  const data = (await res.json()) as PsiResponse;
  const cat = data.lighthouseResult?.categories ?? {};
  const audits = data.lighthouseResult?.audits ?? {};
  const score = (k: string) => (cat[k]?.score == null ? null : Math.round((cat[k].score as number) * 100));
  const num = (k: string) => audits[k]?.numericValue ?? null;
  const p = `psi.${strategy}`;
  const out: Record<string, number | null> = {
    [`${p}.performance`]: score("performance"),
    [`${p}.seo`]: score("seo"),
    [`${p}.accessibility`]: score("accessibility"),
    [`${p}.best_practices`]: score("best-practices"),
    [`${p}.lcp_ms`]: num("largest-contentful-paint"),
    [`${p}.cls`]: num("cumulative-layout-shift"),
    [`${p}.tbt_ms`]: num("total-blocking-time"),
    [`${p}.fcp_ms`]: num("first-contentful-paint"),
  };
  if (strategy === "mobile") {
    const field = data.originLoadingExperience?.metrics ?? {};
    out["crux.lcp_ms"] = field.LARGEST_CONTENTFUL_PAINT_MS?.percentile ?? null;
    out["crux.inp_ms"] = field.INTERACTION_TO_NEXT_PAINT?.percentile ?? null;
    const cls = field.CUMULATIVE_LAYOUT_SHIFT_SCORE?.percentile;
    out["crux.cls"] = cls == null ? null : cls / 100;
  }
  return out;
}
