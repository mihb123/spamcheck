import { db } from "@/lib/db";
import { ApiError } from "@/lib/http";
import { auditMetrics, auditTargets, runAudit, type AuditItem } from "./audit";
import { BOT_KEYS } from "./crawl";
import { addDays, dayDiff, dayRange, isDay, vnDay } from "./days";
import { gscConfigured, gscProperty, inspectUrl, isLocalSite, pageSpeed, pagespeedKeyConfigured, searchAnalytics } from "./google";

export type Metrics = Record<string, number | null>;
export type SourceState = { state: "ok" | "skipped" | "error" | "not_configured"; message?: string };
export type Sources = Record<"index" | "audit" | "psi" | "gsc" | "inspect", SourceState>;
export type Baseline = { day: string; note: string; updated_at: number; updated_by: string | null };
export type SeriesPoint = { day: string; m: Metrics };

const BASELINE_KEY = "seo_baseline";
const MAX_RANGE = 366;

function errMsg(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).slice(0, 300);
}

async function indexMetrics(): Promise<Metrics> {
  const [phones, comments, types] = await db().batch<Record<string, number>>([
    db().prepare(
      `SELECT COUNT(*) AS total,
        SUM(status = 'active' AND comment_count > 0) AS indexable,
        SUM(status = 'active' AND comment_count = 0) AS thin,
        SUM(status <> 'active') AS blocked,
        SUM(status = 'active' AND comment_count > 0 AND updated_at >= unixepoch() - 86400) AS fresh
       FROM phones`,
    ),
    db().prepare(
      `SELECT COUNT(*) AS visible, SUM(created_at >= unixepoch() - 86400) AS new_24h FROM comments WHERE status = 'visible'`,
    ),
    db().prepare("SELECT COUNT(*) AS n FROM call_types WHERE active = 1"),
  ]);
  const p = phones.results[0] ?? {};
  const c = comments.results[0] ?? {};
  const staticPages = 6 + (types.results[0]?.n ?? 0);
  const indexable = p.indexable ?? 0;
  return {
    "index.phones": p.total ?? 0,
    "index.indexable": indexable,
    "index.thin": p.thin ?? 0,
    "index.blocked": p.blocked ?? 0,
    "index.fresh_24h": p.fresh ?? 0,
    "index.sitemap_urls": (indexable + staticPages) * 2,
    "index.comments": c.visible ?? 0,
    "index.comments_24h": c.new_24h ?? 0,
  };
}

async function settle<T>(fn: () => Promise<T>): Promise<{ value?: T; error?: string }> {
  try {
    return { value: await fn() };
  } catch (err) {
    return { error: errMsg(err) };
  }
}

export async function takeSnapshot(trigger: "cron" | "manual"): Promise<{ day: string; metrics: Metrics; sources: Sources }> {
  const day = vnDay();
  const sources: Sources = {
    index: { state: "ok" },
    audit: { state: "ok" },
    psi: { state: "ok" },
    gsc: { state: gscConfigured() ? "ok" : "not_configured" },
    inspect: { state: gscConfigured() ? "ok" : "not_configured" },
  };
  const local = isLocalSite();
  const targets = await auditTargets();

  const [index, audit, psi] = await Promise.all([
    settle(indexMetrics),
    settle(() => runAudit(targets)),
    local
      ? Promise.resolve({ value: undefined, error: undefined })
      : settle(async () => {
          const home = targets[0].url;
          const [mobile, desktop] = await Promise.allSettled([pageSpeed(home, "mobile"), pageSpeed(home, "desktop")]);
          const errors = [mobile, desktop].filter((r) => r.status === "rejected").map((r) => errMsg((r as PromiseRejectedResult).reason));
          if (errors.length === 2) throw new Error(errors[0]);
          if (errors.length) sources.psi = { state: "error", message: errors[0] };
          return { ...(mobile.status === "fulfilled" && mobile.value), ...(desktop.status === "fulfilled" && desktop.value) };
        }),
  ]);

  if (local) sources.psi = { state: "skipped", message: "SITE_URL là localhost, PageSpeed không truy cập được" };
  else if (psi.error) sources.psi = { state: "error", message: psi.error };
  if (index.error) sources.index = { state: "error", message: index.error };
  if (audit.error) sources.audit = { state: "error", message: audit.error };

  const items: AuditItem[] = audit.value ?? [];
  if (gscConfigured() && items.length) {
    const pages = items.filter((i) => i.kind === "page" && i.status === 200);
    let failed: string | undefined;
    for (const item of pages) {
      try {
        item.google = await inspectUrl(item.url);
        if (item.expect_index && item.google.verdict !== "PASS") item.issues.push("google_not_indexed");
      } catch (err) {
        item.google_error = errMsg(err);
        failed ??= item.google_error;
      }
    }
    if (failed) sources.inspect = { state: "error", message: failed };
  }

  const metrics: Metrics = { ...index.value, ...(items.length > 0 && auditMetrics(items)), ...psi.value };
  await db()
    .prepare(
      `INSERT INTO seo_snapshots (day, metrics, audit, sources, trigger) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (day) DO UPDATE SET metrics = excluded.metrics, audit = excluded.audit, sources = excluded.sources,
         trigger = excluded.trigger, updated_at = unixepoch()`,
    )
    .bind(day, JSON.stringify(metrics), JSON.stringify(items), JSON.stringify(sources), trigger)
    .run();
  return { day, metrics, sources };
}

export async function getBaseline(): Promise<Baseline | null> {
  const row = await db()
    .prepare(
      "SELECT s.value, s.updated_at, u.email AS updated_by FROM settings s LEFT JOIN users u ON u.id = s.updated_by WHERE s.key = ?",
    )
    .bind(BASELINE_KEY)
    .first<{ value: string; updated_at: number; updated_by: string | null }>();
  if (!row) return null;
  try {
    const v = JSON.parse(row.value) as { day?: string; note?: string };
    return isDay(v.day) ? { day: v.day, note: v.note ?? "", updated_at: row.updated_at, updated_by: row.updated_by } : null;
  } catch {
    return null;
  }
}

export async function setBaseline(day: string, note: string, userId: number): Promise<Baseline | null> {
  if (!isDay(day) || day > vnDay()) throw new ApiError(400, "invalid_day", "Ngày baseline không hợp lệ");
  await db()
    .prepare(
      `INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, unixepoch())
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    )
    .bind(BASELINE_KEY, JSON.stringify({ day, note: note.slice(0, 200) }), userId)
    .run();
  return getBaseline();
}

export async function clearBaseline(): Promise<void> {
  await db().prepare("DELETE FROM settings WHERE key = ?").bind(BASELINE_KEY).run();
}

export function parseRange(sp: URLSearchParams): { from: string; to: string } {
  const today = vnDay();
  const to = isDay(sp.get("to")) ? (sp.get("to") as string) : today;
  const from = isDay(sp.get("from")) ? (sp.get("from") as string) : addDays(to, -29);
  if (from > to || dayDiff(from, to) >= MAX_RANGE) throw new ApiError(400, "invalid_range", "Khoảng ngày không hợp lệ");
  return { from, to: to > today ? today : to };
}

async function snapshotSeries(from: string, to: string): Promise<Map<string, Metrics>> {
  const { results } = await db()
    .prepare("SELECT day, metrics FROM seo_snapshots WHERE day BETWEEN ? AND ? ORDER BY day")
    .bind(from, to)
    .all<{ day: string; metrics: string }>();
  return new Map(results.map((r) => [r.day, JSON.parse(r.metrics) as Metrics]));
}

async function crawlSeries(from: string, to: string): Promise<Map<string, Metrics>> {
  const { results } = await db()
    .prepare("SELECT day, bot, SUM(hits) AS hits, SUM(CASE WHEN status >= 400 THEN hits ELSE 0 END) AS errors FROM seo_crawls WHERE day BETWEEN ? AND ? GROUP BY day, bot")
    .bind(from, to)
    .all<{ day: string; bot: string; hits: number; errors: number }>();
  const out = new Map<string, Metrics>();
  for (const r of results) {
    const m = out.get(r.day) ?? {};
    m[`crawl.${r.bot}`] = (m[`crawl.${r.bot}`] ?? 0) + r.hits;
    m["crawl.errors"] = (m["crawl.errors"] ?? 0) + r.errors;
    m["crawl.total"] = (m["crawl.total"] ?? 0) + r.hits;
    out.set(r.day, m);
  }
  return out;
}

async function gscSeries(from: string, to: string): Promise<Map<string, Metrics>> {
  const rows = await searchAnalytics({ from, to, dimensions: ["date"] });
  return new Map(
    rows.map((r) => [
      r.keys[0],
      { "gsc.clicks": r.clicks, "gsc.impressions": r.impressions, "gsc.ctr": r.ctr * 100, "gsc.position": r.position },
    ]),
  );
}

async function series(from: string, to: string, gsc: boolean): Promise<{ points: SeriesPoint[]; gscError?: string }> {
  const [snaps, crawls, g] = await Promise.all([
    snapshotSeries(from, to),
    crawlSeries(from, to),
    gsc ? settle(() => gscSeries(from, to)) : Promise.resolve({ value: undefined, error: undefined }),
  ]);
  const hasCrawlLog = crawls.size > 0;
  const points = dayRange(from, to).map((day) => {
    const m: Metrics = { ...snaps.get(day), ...g.value?.get(day) };
    const c = crawls.get(day);
    if (c || hasCrawlLog) {
      for (const b of BOT_KEYS) m[`crawl.${b}`] = c?.[`crawl.${b}`] ?? 0;
      m["crawl.errors"] = c?.["crawl.errors"] ?? 0;
      m["crawl.total"] = c?.["crawl.total"] ?? 0;
    }
    return { day, m };
  });
  return { points, gscError: g.error };
}

export async function overview(from: string, to: string) {
  const baseline = await getBaseline();
  const gsc = gscConfigured();
  const span = dayDiff(from, to);
  const [current, base, latest, days] = await Promise.all([
    series(from, to, gsc),
    baseline ? series(addDays(baseline.day, -span), baseline.day, gsc) : Promise.resolve(null),
    db()
      .prepare("SELECT day, sources, trigger, updated_at FROM seo_snapshots ORDER BY day DESC LIMIT 1")
      .first<{ day: string; sources: string; trigger: string; updated_at: number }>(),
    db().prepare("SELECT day FROM seo_snapshots ORDER BY day DESC LIMIT 400").all<{ day: string }>(),
  ]);
  const firstCrawl = await db().prepare("SELECT MIN(day) AS day FROM seo_crawls").first<{ day: string | null }>();
  return {
    from,
    to,
    baseline,
    series: current.points,
    baseline_series: base?.points ?? [],
    snapshot_days: days.results.map((r) => r.day),
    crawl_since: firstCrawl?.day ?? null,
    latest: latest
      ? { day: latest.day, trigger: latest.trigger, updated_at: latest.updated_at, sources: JSON.parse(latest.sources) as Sources }
      : null,
    gsc: { configured: gsc, property: gscProperty(), error: current.gscError ?? base?.gscError ?? null },
    psi_key: pagespeedKeyConfigured(),
  };
}

export async function auditDetail(day: string | null) {
  const row = day
    ? await db().prepare("SELECT day, audit, updated_at FROM seo_snapshots WHERE day = ?").bind(day).first<{ day: string; audit: string; updated_at: number }>()
    : await db().prepare("SELECT day, audit, updated_at FROM seo_snapshots ORDER BY day DESC LIMIT 1").first<{ day: string; audit: string; updated_at: number }>();
  if (!row) return { day: null, updated_at: null, items: [] as AuditItem[] };
  return { day: row.day, updated_at: row.updated_at, items: JSON.parse(row.audit) as AuditItem[] };
}

type CrawlAgg = { bot: string; hits: number; ok: number; redirect: number; client_error: number; server_error: number; last_at: number | null; last_path: string | null };

async function crawlAgg(from: string, to: string): Promise<Map<string, CrawlAgg>> {
  const { results } = await db()
    .prepare(
      `SELECT bot, SUM(hits) AS hits,
        SUM(CASE WHEN status < 300 THEN hits ELSE 0 END) AS ok,
        SUM(CASE WHEN status >= 300 AND status < 400 THEN hits ELSE 0 END) AS redirect,
        SUM(CASE WHEN status >= 400 AND status < 500 THEN hits ELSE 0 END) AS client_error,
        SUM(CASE WHEN status >= 500 THEN hits ELSE 0 END) AS server_error,
        MAX(last_at) AS last_at
       FROM seo_crawls WHERE day BETWEEN ? AND ? GROUP BY bot`,
    )
    .bind(from, to)
    .all<CrawlAgg>();
  const last = await db()
    .prepare(
      `SELECT bot, last_path FROM seo_crawls c WHERE day BETWEEN ? AND ?
       AND last_at = (SELECT MAX(last_at) FROM seo_crawls c2 WHERE c2.bot = c.bot AND c2.day BETWEEN ? AND ?)`,
    )
    .bind(from, to, from, to)
    .all<{ bot: string; last_path: string }>();
  const paths = new Map(last.results.map((r) => [r.bot, r.last_path]));
  return new Map(results.map((r) => [r.bot, { ...r, last_path: paths.get(r.bot) ?? null }]));
}

export async function crawlTable(from: string, to: string) {
  const baseline = await getBaseline();
  const span = dayDiff(from, to);
  const [cur, base] = await Promise.all([
    crawlAgg(from, to),
    baseline ? crawlAgg(addDays(baseline.day, -span), baseline.day) : Promise.resolve(new Map<string, CrawlAgg>()),
  ]);
  const bots = BOT_KEYS.filter((b) => cur.has(b) || base.has(b));
  const items = bots
    .map((bot) => ({ ...(cur.get(bot) ?? { bot, hits: 0, ok: 0, redirect: 0, client_error: 0, server_error: 0, last_at: null, last_path: null }), baseline_hits: baseline ? (base.get(bot)?.hits ?? 0) : null }))
    .toSorted((a, b) => b.hits - a.hits);
  return { from, to, baseline, items };
}

export type GscTableRow = {
  key: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
  baseline: { clicks: number; impressions: number; ctr: number; position: number } | null;
};

export async function gscTable(dimension: "query" | "page", from: string, to: string) {
  const baseline = await getBaseline();
  if (!gscConfigured()) return { from, to, baseline, configured: false, items: [] as GscTableRow[] };
  const span = dayDiff(from, to);
  const [cur, base] = await Promise.all([
    searchAnalytics({ from, to, dimensions: [dimension], rowLimit: 100 }),
    baseline ? searchAnalytics({ from: addDays(baseline.day, -span), to: baseline.day, dimensions: [dimension], rowLimit: 5000 }) : Promise.resolve(null),
  ]);
  const baseMap = new Map((base ?? []).map((r) => [r.keys[0], r]));
  const items: GscTableRow[] = cur.map((r) => {
    const b = baseMap.get(r.keys[0]);
    return {
      key: r.keys[0],
      clicks: r.clicks,
      impressions: r.impressions,
      ctr: r.ctr * 100,
      position: r.position,
      baseline: base ? (b ? { clicks: b.clicks, impressions: b.impressions, ctr: b.ctr * 100, position: b.position } : { clicks: 0, impressions: 0, ctr: 0, position: 0 }) : null,
    };
  });
  return { from, to, baseline, configured: true, items };
}
