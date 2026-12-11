"use client";

import { useLocale, useTranslations } from "next-intl";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import { formatDay } from "@/lib/seo/days";
import { cn } from "@/lib/utils";
import { ListState, useAdminData } from "../shared";
import { compare, formatter } from "./metrics";
import type { Baseline, SeoRange } from "./seo-panel";

type CrawlRow = {
  bot: string;
  hits: number;
  ok: number;
  redirect: number;
  client_error: number;
  server_error: number;
  last_at: number | null;
  last_path: string | null;
  baseline_hits: number | null;
};
type CrawlData = { from: string; to: string; baseline: Baseline | null; items: CrawlRow[] };

function betterFor(bot: string): "up" | null {
  return bot === "ai" || bot === "seo_tool" || bot === "social" ? null : "up";
}

const TONE = { good: "text-success", bad: "text-destructive", neutral: "text-muted-foreground" } as const;

export function SeoCrawls({ range, since }: { range: SeoRange; since: string | null }) {
  const t = useTranslations("Admin.seo");
  const locale = useLocale();
  const fmt = formatter(locale);
  const data = useAdminData<CrawlData>("/api/v1/admin/seo/crawls", range);
  const items = data.data?.items ?? [];
  const hasBase = !!data.data?.baseline;
  const total = items.reduce(
    (s, r) => ({
      hits: s.hits + r.hits,
      ok: s.ok + r.ok,
      redirect: s.redirect + r.redirect,
      client_error: s.client_error + r.client_error,
      server_error: s.server_error + r.server_error,
      base: s.base + (r.baseline_hits ?? 0),
    }),
    { hits: 0, ok: 0, redirect: 0, client_error: 0, server_error: 0, base: 0 },
  );

  const delta = (cur: number, base: number | null, better: "up" | null) => {
    const c = compare(cur, base, better);
    return c ? <span className={TONE[c.tone]}>{fmt(c.diff, "int", true)}</span> : "—";
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        {since ? t("crawlNote", { day: formatDay(since, locale) }) : t("noCrawl")}
      </p>
      <ListState loading={data.loading} error={data.error} empty={!items.length} onRetry={data.reload} />
      {items.length > 0 && (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Bot</TableHead>
                <TableHead className="text-right">{t("colHits")}</TableHead>
                {hasBase && <TableHead className="text-right">{t("baselineTag")}</TableHead>}
                {hasBase && <TableHead className="text-right">±</TableHead>}
                <TableHead className="text-right">2xx</TableHead>
                <TableHead className="text-right">3xx</TableHead>
                <TableHead className="text-right">4xx</TableHead>
                <TableHead className="text-right">5xx</TableHead>
                <TableHead className="hidden lg:table-cell">{t("colLastSeen")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((r) => (
                <TableRow key={r.bot}>
                  <TableCell className="font-medium">{t(`bot.${r.bot}`)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmt(r.hits)}</TableCell>
                  {hasBase && <TableCell className="text-right tabular-nums text-muted-foreground">{fmt(r.baseline_hits)}</TableCell>}
                  {hasBase && <TableCell className="text-right tabular-nums">{delta(r.hits, r.baseline_hits, betterFor(r.bot))}</TableCell>}
                  <TableCell className="text-right tabular-nums">{fmt(r.ok)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmt(r.redirect)}</TableCell>
                  <TableCell className={cn("text-right tabular-nums", r.client_error > 0 && "text-warning")}>{fmt(r.client_error)}</TableCell>
                  <TableCell className={cn("text-right tabular-nums", r.server_error > 0 && "text-destructive")}>{fmt(r.server_error)}</TableCell>
                  <TableCell className="hidden max-w-64 truncate text-xs text-muted-foreground lg:table-cell" title={r.last_path ?? undefined}>
                    {r.last_at ? `${formatDateTime(r.last_at, locale)} · ${r.last_path ?? ""}` : "—"}
                  </TableCell>
                </TableRow>
              ))}
              <TableRow className="font-medium">
                <TableCell>{t("totalRow")}</TableCell>
                <TableCell className="text-right tabular-nums">{fmt(total.hits)}</TableCell>
                {hasBase && <TableCell className="text-right tabular-nums text-muted-foreground">{fmt(total.base)}</TableCell>}
                {hasBase && <TableCell className="text-right tabular-nums">{delta(total.hits, total.base, null)}</TableCell>}
                <TableCell className="text-right tabular-nums">{fmt(total.ok)}</TableCell>
                <TableCell className="text-right tabular-nums">{fmt(total.redirect)}</TableCell>
                <TableCell className="text-right tabular-nums">{fmt(total.client_error)}</TableCell>
                <TableCell className="text-right tabular-nums">{fmt(total.server_error)}</TableCell>
                <TableCell className="hidden lg:table-cell" />
              </TableRow>
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
