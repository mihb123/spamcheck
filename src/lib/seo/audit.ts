import { db } from "@/lib/db";
import { phoneFromE164, phonePath } from "@/lib/phone";
import { localeUrl, siteUrl } from "@/lib/site";
import { AUDIT_UA } from "./crawl";
import type { Inspection } from "./google";

export type AuditKind = "page" | "robots" | "sitemap";

export type AuditTarget = { url: string; kind: AuditKind; expect_index: boolean; group: string };

export type AuditItem = AuditTarget & {
  status: number;
  ms: number;
  bytes: number;
  title: string | null;
  title_len: number;
  desc_len: number;
  canonical: string | null;
  hreflang: number;
  h1: number;
  jsonld: number;
  noindex: boolean;
  cache: string | null;
  issues: string[];
  error?: string;
  google?: Inspection | null;
  google_error?: string;
};

const SLOW_MS = 1500;

function page(href: string, group: string, locale: "vi" | "en" = "vi"): AuditTarget {
  return { url: localeUrl(href, locale), kind: "page", expect_index: true, group };
}

export async function auditTargets(): Promise<AuditTarget[]> {
  const targets: AuditTarget[] = [
    page("/", "home"),
    page("/", "home", "en"),
    page("/moi-nhat", "list"),
    page("/bao-nhieu-nhat", "list"),
    page("/gioi-thieu", "static"),
    { url: siteUrl("/robots.txt"), kind: "robots", expect_index: false, group: "file" },
    { url: siteUrl("/sitemap.xml"), kind: "sitemap", expect_index: false, group: "file" },
  ];
  const [top, newest] = await db().batch<{ e164: string }>([
    db().prepare("SELECT e164 FROM phones WHERE status = 'active' AND comment_count > 0 ORDER BY comment_count DESC, id LIMIT 3"),
    db().prepare("SELECT e164 FROM phones WHERE status = 'active' AND comment_count > 0 ORDER BY last_reported_at DESC LIMIT 3"),
  ]);
  const seen = new Set<string>();
  for (const [rows, group] of [
    [top.results, "phone_top"],
    [newest.results, "phone_new"],
  ] as const) {
    for (const r of rows) {
      const p = phoneFromE164(r.e164);
      if (!p || seen.has(r.e164)) continue;
      seen.add(r.e164);
      targets.push(page(phonePath(p), group));
    }
  }
  const first = [...seen][0];
  const p = first ? phoneFromE164(first) : null;
  if (p) targets.push(page(phonePath(p), "phone_top", "en"));
  return targets;
}

type Parsed = {
  title: string;
  desc: string | null;
  canonical: string | null;
  hreflang: number;
  h1: number;
  jsonld: string[];
  robots: string;
  lang: string | null;
  og_image: boolean;
};

async function parseHtml(res: Response): Promise<{ parsed: Parsed; bytes: number }> {
  const parsed: Parsed = { title: "", desc: null, canonical: null, hreflang: 0, h1: 0, jsonld: [], robots: "", lang: null, og_image: false };
  let inTitle = false;
  let ld = -1;
  const rewritten = new HTMLRewriter()
    .on("html", { element: (e) => void (parsed.lang = e.getAttribute("lang")) })
    .on("head > title", {
      element: (e) => {
        inTitle = true;
        e.onEndTag(() => void (inTitle = false));
      },
      text: (t) => void (inTitle && (parsed.title += t.text)),
    })
    .on("meta", {
      element: (e) => {
        const name = (e.getAttribute("name") ?? e.getAttribute("property") ?? "").toLowerCase();
        const content = e.getAttribute("content") ?? "";
        if (name === "description") parsed.desc = content;
        if (name === "robots" || name === "googlebot") parsed.robots += ` ${content.toLowerCase()}`;
        if (name === "og:image" && content) parsed.og_image = true;
      },
    })
    .on("link", {
      element: (e) => {
        const rel = (e.getAttribute("rel") ?? "").toLowerCase();
        if (rel === "canonical") parsed.canonical = e.getAttribute("href");
        if (rel === "alternate" && e.getAttribute("hreflang")) parsed.hreflang++;
      },
    })
    .on("h1", { element: () => void parsed.h1++ })
    .on('script[type="application/ld+json"]', {
      element: () => void (ld = parsed.jsonld.push("") - 1),
      text: (t) => {
        if (ld >= 0) parsed.jsonld[ld] += t.text;
        if (t.lastInTextNode) ld = -1;
      },
    })
    .transform(res);
  const buf = await rewritten.arrayBuffer();
  return { parsed, bytes: buf.byteLength };
}

async function auditOne(target: AuditTarget): Promise<AuditItem> {
  const item: AuditItem = {
    ...target,
    status: 0,
    ms: 0,
    bytes: 0,
    title: null,
    title_len: 0,
    desc_len: 0,
    canonical: null,
    hreflang: 0,
    h1: 0,
    jsonld: 0,
    noindex: false,
    cache: null,
    issues: [],
  };
  const start = Date.now();
  try {
    const res = await fetch(target.url, {
      headers: { "user-agent": AUDIT_UA, accept: "text/html,application/xml;q=0.9,*/*;q=0.8" },
      redirect: "manual",
      signal: AbortSignal.timeout(20000),
    });
    item.status = res.status;
    item.cache = res.headers.get("cache-control");
    const xRobots = (res.headers.get("x-robots-tag") ?? "").toLowerCase();
    if (res.status !== 200) item.issues.push("status");
    if (target.kind === "page") {
      const { parsed, bytes } = await parseHtml(res);
      item.ms = Date.now() - start;
      item.bytes = bytes;
      const title = parsed.title.trim();
      item.title = title || null;
      item.title_len = [...title].length;
      item.desc_len = parsed.desc ? [...parsed.desc.trim()].length : 0;
      item.canonical = parsed.canonical;
      item.hreflang = parsed.hreflang;
      item.h1 = parsed.h1;
      item.jsonld = parsed.jsonld.length;
      item.noindex = parsed.robots.includes("noindex") || xRobots.includes("noindex");
      if (!title) item.issues.push("title_missing");
      else if (item.title_len > 70) item.issues.push("title_long");
      else if (item.title_len < 15) item.issues.push("title_short");
      if (!parsed.desc?.trim()) item.issues.push("desc_missing");
      else if (item.desc_len > 170) item.issues.push("desc_long");
      else if (item.desc_len < 50) item.issues.push("desc_short");
      if (!parsed.canonical) item.issues.push("canonical_missing");
      else if (target.expect_index && !sameUrl(parsed.canonical, target.url)) item.issues.push("canonical_mismatch");
      if (target.expect_index && item.noindex) item.issues.push("noindex");
      if (parsed.hreflang < 3) item.issues.push("hreflang");
      if (parsed.h1 !== 1) item.issues.push("h1");
      if (!parsed.lang) item.issues.push("lang");
      if (!parsed.og_image) item.issues.push("og_image");
      if (parsed.jsonld.some((s) => !validJson(s))) item.issues.push("jsonld_invalid");
    } else {
      const text = await res.text();
      item.ms = Date.now() - start;
      item.bytes = new TextEncoder().encode(text).byteLength;
      if (target.kind === "robots" && !/^sitemap:/im.test(text)) item.issues.push("robots_sitemap");
      if (target.kind === "robots" && /^disallow:\s*\/\s*$/im.test(text)) item.issues.push("robots_block_all");
      if (target.kind === "sitemap" && !/<(sitemapindex|urlset)\b/.test(text)) item.issues.push("sitemap_invalid");
    }
    if (item.ms > SLOW_MS) item.issues.push("slow");
  } catch (err) {
    item.ms = Date.now() - start;
    item.error = err instanceof Error ? err.message : String(err);
    item.issues.push("fetch_error");
  }
  return item;
}

function sameUrl(a: string, b: string): boolean {
  return a.replace(/\/+$/, "") === b.replace(/\/+$/, "");
}

function validJson(s: string): boolean {
  try {
    JSON.parse(s);
    return true;
  } catch {
    return false;
  }
}

export async function runAudit(targets: AuditTarget[]): Promise<AuditItem[]> {
  const out: AuditItem[] = [];
  for (let i = 0; i < targets.length; i += 4) out.push(...(await Promise.all(targets.slice(i, i + 4).map(auditOne))));
  return out;
}

export function auditMetrics(items: AuditItem[]): Record<string, number | null> {
  const ok = items.filter((i) => i.status === 200);
  const pages = items.filter((i) => i.kind === "page");
  const avg = ok.length ? Math.round(ok.reduce((s, i) => s + i.ms, 0) / ok.length) : null;
  const inspected = items.filter((i) => i.google);
  return {
    "audit.urls": items.length,
    "audit.clean": items.filter((i) => !i.issues.length).length,
    "audit.issues": items.reduce((s, i) => s + i.issues.length, 0),
    "audit.errors": items.filter((i) => i.status !== 200).length,
    "audit.avg_ms": avg,
    "audit.max_ms": ok.length ? Math.max(...ok.map((i) => i.ms)) : null,
    "audit.avg_kb": pages.length ? Math.round(pages.reduce((s, i) => s + i.bytes, 0) / pages.length / 1024) : null,
    "gsc.inspected": inspected.length || null,
    "gsc.indexed": inspected.length ? inspected.filter((i) => i.google?.verdict === "PASS").length : null,
  };
}
