"use client";

import { ArrowDownRightIcon, ArrowUpRightIcon, MinusIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { lazy, Suspense } from "react";
import { formatDay } from "@/lib/seo/days";
import { cn } from "@/lib/utils";
import type { PanelProps } from "../shared";
import { aggregate, chartBaseline, compare, findKpi, formatter, GROUPS, type Kpi, type Tone } from "./metrics";
import type { Overview } from "./seo-panel";

const SeoChart = lazy(() => import("./seo-chart"));

const TONE: Record<Tone, string> = {
  good: "text-success",
  bad: "text-destructive",
  neutral: "text-muted-foreground",
};

export function SeoOverview({ overview, metric, update }: { overview: Overview; metric?: string; update: PanelProps["update"] }) {
  const t = useTranslations("Admin.seo");
  const locale = useLocale();
  const fmt = formatter(locale);
  const selected = findKpi(metric);
  const hasBase = !!overview.baseline;

  const card = (kpi: Kpi) => {
    const cur = aggregate(overview.series, kpi);
    const base = hasBase ? aggregate(overview.baseline_series, kpi) : null;
    const cmp = compare(cur, base, kpi.better);
    const active = kpi.key === selected.key;
    const Arrow = !cmp || Math.abs(cmp.diff) < 1e-9 ? MinusIcon : cmp.diff > 0 ? ArrowUpRightIcon : ArrowDownRightIcon;
    return (
      <button
        key={kpi.key}
        type="button"
        aria-pressed={active}
        onClick={() => update({ metric: kpi.key === GROUPS[0].kpis[0].key ? undefined : kpi.key }, true)}
        className={cn(
          "flex min-w-0 flex-col gap-1 rounded-xl border p-3 text-left transition-colors hover:bg-accent",
          active && "border-border-strong bg-muted",
        )}
      >
        <span className="truncate text-xs text-muted-foreground" title={t(`metric.${kpi.key}`)}>
          {t(`metric.${kpi.key}`)}
        </span>
        <span className="text-xl font-semibold tabular-nums">{fmt(cur, kpi.fmt)}</span>
        {hasBase && (
          <span className="flex flex-wrap items-center gap-x-1.5 text-xs tabular-nums">
            <span className={cn("inline-flex items-center gap-0.5 font-medium", cmp ? TONE[cmp.tone] : "text-muted-foreground")}>
              <Arrow className="size-3.5" />
              {cmp ? fmt(cmp.diff, kpi.fmt, true) : "—"}
              {cmp?.pct != null && Math.abs(cmp.diff) >= 1e-9 && ` (${fmt(cmp.pct, "pct", true)})`}
            </span>
            <span className="text-muted-foreground">{t("vsBaseline", { value: fmt(base, kpi.fmt) })}</span>
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {!hasBase && <p className="rounded-xl border border-dashed p-3 text-sm text-muted-foreground">{t("noBaseline")}</p>}
      {hasBase && overview.baseline && (
        <p className="text-xs text-muted-foreground">
          {t("compareNote", {
            from: formatDay(overview.from, locale),
            to: formatDay(overview.to, locale),
            bfrom: formatDay(overview.baseline_series[0]?.day ?? overview.baseline.day, locale),
            bto: formatDay(overview.baseline.day, locale),
          })}
        </p>
      )}

      <section className="flex flex-col gap-2 rounded-xl border p-3 sm:p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-medium">{t(`metric.${selected.key}`)}</h2>
          <span className="text-xs text-muted-foreground">{t(`agg.${selected.agg}`)}</span>
        </div>
        <Suspense fallback={<div className="h-64" />}>
          <SeoChart
            series={overview.series}
            kpi={selected}
            baselineValue={hasBase ? chartBaseline(overview.baseline_series, selected) : null}
            baselineDay={overview.baseline?.day ?? null}
          />
        </Suspense>
      </section>

      {GROUPS.map((g) => (
        <section key={g.id} className="flex flex-col gap-2">
          <h2 className="text-sm font-medium">{t(`group.${g.id}`)}</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">{g.kpis.map(card)}</div>
        </section>
      ))}
    </div>
  );
}
