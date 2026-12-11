"use client";

import { BotIcon, CameraIcon, FileSearchIcon, FlagIcon, GaugeIcon, Loader2Icon, SearchIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { addDays, formatDay, isDay, monthStart, vnDay } from "@/lib/seo/days";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ListState, TextField, useAction, useAdminData, type PanelProps } from "../shared";
import type { SeriesPoint } from "./metrics";
import { SeoAudit } from "./seo-audit";
import { SeoCrawls } from "./seo-crawls";
import { SeoGsc } from "./seo-gsc";
import { SeoOverview } from "./seo-overview";

export type Baseline = { day: string; note: string; updated_at: number; updated_by: string | null };
type SourceState = { state: "ok" | "skipped" | "error" | "not_configured"; message?: string };
export type Overview = {
  from: string;
  to: string;
  baseline: Baseline | null;
  series: SeriesPoint[];
  baseline_series: SeriesPoint[];
  snapshot_days: string[];
  crawl_since: string | null;
  latest: { day: string; trigger: string; updated_at: number; sources: Record<string, SourceState> } | null;
  gsc: { configured: boolean; property: string; error: string | null };
  psi_key: boolean;
};

const VIEWS = ["overview", "audit", "crawls", "gsc"] as const;
type View = (typeof VIEWS)[number];
const VIEW_ICONS = { overview: GaugeIcon, audit: FileSearchIcon, crawls: BotIcon, gsc: SearchIcon } as const;
const DEFAULT_SPAN = 29;

export type SeoRange = { from: string; to: string };

function presets(today: string) {
  return [
    { id: "d7", from: addDays(today, -6), to: today },
    { id: "d30", from: addDays(today, -DEFAULT_SPAN), to: today },
    { id: "d90", from: addDays(today, -89), to: today },
    { id: "thisMonth", from: monthStart(today), to: today },
    { id: "lastMonth", from: monthStart(today, -1), to: addDays(monthStart(today), -1) },
    { id: "last3Months", from: monthStart(today, -2), to: today },
  ] as const;
}

export function SeoPanel({ params, update }: PanelProps) {
  const t = useTranslations("Admin.seo");
  const locale = useLocale();
  const today = vnDay();
  const to = isDay(params.to) && params.to <= today ? params.to : today;
  const from = isDay(params.from) && params.from <= to ? params.from : addDays(to, -DEFAULT_SPAN);
  const view: View = VIEWS.find((v) => v === params.view) ?? "overview";
  const data = useAdminData<Overview>("/api/v1/admin/seo", { from, to });
  const snapshot = useAction(data.reload);
  const [editing, setEditing] = useState(false);
  const overview = data.data;

  const setRange = (r: SeoRange) =>
    update({ from: r.from === addDays(today, -DEFAULT_SPAN) && r.to === today ? undefined : r.from, to: r.to === today ? undefined : r.to }, true);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1">
          {presets(today).map((p) => (
            <Button
              key={p.id}
              size="sm"
              variant={p.from === from && p.to === to ? "secondary" : "ghost"}
              onClick={() => setRange(p)}
            >
              {t(`preset.${p.id}`)}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <Input
            type="date"
            aria-label={t("from")}
            value={from}
            max={to}
            onChange={(e) => isDay(e.target.value) && setRange({ from: e.target.value, to })}
            className="h-8 w-38 text-base md:text-sm"
          />
          <span className="text-muted-foreground">–</span>
          <Input
            type="date"
            aria-label={t("to")}
            value={to}
            min={from}
            max={today}
            onChange={(e) => isDay(e.target.value) && setRange({ from, to: e.target.value })}
            className="h-8 w-38 text-base md:text-sm"
          />
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {data.loading && overview && <Loader2Icon className="size-4 animate-spin text-muted-foreground" />}
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <FlagIcon />
            {overview?.baseline ? t("baselineShort", { day: formatDay(overview.baseline.day, locale) }) : t("setBaseline")}
          </Button>
          <Button size="sm" disabled={snapshot.busy} onClick={() => snapshot.run("/api/v1/admin/seo/snapshots", undefined, "POST")}>
            {snapshot.busy ? <Loader2Icon className="animate-spin" /> : <CameraIcon />}
            {snapshot.busy ? t("snapshotting") : t("snapshotNow")}
          </Button>
        </div>
      </div>
      {snapshot.error && <p className="text-sm text-destructive">{snapshot.error}</p>}

      <ListState loading={data.loading} error={data.error} empty={!overview} onRetry={data.reload} />

      {overview && (
        <>
          <SourcesBar overview={overview} />
          <Tabs value={view} onValueChange={(v) => update({ view: v === "overview" ? undefined : (v as string), day: undefined }, true)} className="gap-4">
            <TabsList variant="line" className="w-full justify-start sm:w-fit">
              {VIEWS.map((v) => {
                const Icon = VIEW_ICONS[v];
                return (
                  <TabsTrigger key={v} value={v} aria-label={t(`view.${v}`)} title={t(`view.${v}`)}>
                    <Icon />
                    <span className="hidden sm:inline">{t(`view.${v}`)}</span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
            {view === "overview" && <SeoOverview overview={overview} metric={params.metric} update={update} />}
            {view === "audit" && <SeoAudit overview={overview} day={params.day} update={update} />}
            {view === "crawls" && <SeoCrawls range={{ from, to }} since={overview.crawl_since} />}
            {view === "gsc" && <SeoGsc range={{ from, to }} overview={overview} dimension={params.dim} update={update} />}
          </Tabs>
        </>
      )}

      <BaselineDialog
        open={editing}
        baseline={overview?.baseline ?? null}
        snapshotDays={overview?.snapshot_days ?? []}
        today={today}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false);
          data.reload();
        }}
      />
    </div>
  );
}

const STATE_TONE: Record<SourceState["state"], string> = {
  ok: "border-success/40 text-success",
  skipped: "text-muted-foreground",
  not_configured: "border-warning/50 text-warning",
  error: "border-destructive/40 text-destructive",
};

function SourcesBar({ overview }: { overview: Overview }) {
  const t = useTranslations("Admin.seo");
  const locale = useLocale();
  const latest = overview.latest;
  const sources: [string, SourceState][] = latest
    ? (["index", "audit", "psi", "gsc", "inspect"] as const).map((k) => [k, latest.sources[k] ?? { state: "skipped" }])
    : [];
  if (overview.gsc.error) sources.push(["gscLive", { state: "error", message: overview.gsc.error }]);
  return (
    <div className="flex flex-col gap-2 rounded-xl border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
        <span>
          {latest
            ? t("latestSnapshot", {
                at: formatDateTime(latest.updated_at, locale),
                trigger: t(`trigger.${latest.trigger === "manual" ? "manual" : "cron"}`),
              })
            : t("noSnapshot")}
        </span>
        <span>{overview.crawl_since ? t("crawlSince", { day: formatDay(overview.crawl_since, locale) }) : t("noCrawl")}</span>
        {overview.baseline && (
          <span>
            {t("baselineInfo", { day: formatDay(overview.baseline.day, locale) })}
            {overview.baseline.note && ` — ${overview.baseline.note}`}
          </span>
        )}
      </div>
      {sources.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {sources.map(([k, s]) => (
            <Badge key={k} variant="outline" className={cn("h-auto max-w-full whitespace-normal py-0.5 text-left", STATE_TONE[s.state])} title={s.message}>
              {t(`source.${k}`)}: {t(`sourceState.${s.state}`)}
              {s.state !== "ok" && s.message && <span className="truncate font-normal opacity-80"> — {s.message}</span>}
            </Badge>
          ))}
        </div>
      )}
      {!overview.gsc.configured && <p className="text-xs text-muted-foreground">{t("gscHint")}</p>}
    </div>
  );
}

function BaselineDialog({
  open,
  baseline,
  snapshotDays,
  today,
  onClose,
  onSaved,
}: {
  open: boolean;
  baseline: Baseline | null;
  snapshotDays: string[];
  today: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("Admin.seo");
  const ta = useTranslations("Admin");
  const locale = useLocale();
  const [form, setForm] = useState({ day: baseline?.day ?? today, note: baseline?.note ?? "" });
  const [prev, setPrev] = useState({ open, baseline });
  if (prev.open !== open || prev.baseline !== baseline) {
    setPrev({ open, baseline });
    if (open) setForm({ day: baseline?.day ?? snapshotDays[0] ?? today, note: baseline?.note ?? "" });
  }
  const action = useAction(onSaved);
  const hasSnapshot = snapshotDays.includes(form.day);
  const recent = snapshotDays.slice(0, 6);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void action.run("/api/v1/admin/seo/baseline", form, "PUT");
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("baselineTitle")}</DialogTitle>
            <DialogDescription>{t("baselineHelp")}</DialogDescription>
          </DialogHeader>
          <TextField
            id="seo-baseline-day"
            label={t("baselineDay")}
            type="date"
            required
            max={today}
            value={form.day}
            onChange={(v) => setForm((f) => ({ ...f, day: v }))}
            className="h-9 text-base md:text-sm"
          />
          {recent.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {recent.map((d) => (
                <Button key={d} type="button" size="xs" variant={d === form.day ? "secondary" : "outline"} onClick={() => setForm((f) => ({ ...f, day: d }))}>
                  {formatDay(d, locale)}
                </Button>
              ))}
            </div>
          )}
          {isDay(form.day) && !hasSnapshot && <p className="text-xs text-warning">{t("baselineNoSnapshot")}</p>}
          <TextField
            id="seo-baseline-note"
            label={t("baselineNote")}
            maxLength={200}
            placeholder={t("baselineNotePlaceholder")}
            value={form.note}
            onChange={(v) => setForm((f) => ({ ...f, note: v }))}
            className="h-9 text-base md:text-sm"
          />
          {action.error && <p className="text-sm text-destructive">{action.error}</p>}
          <DialogFooter className="sm:justify-between">
            {baseline ? (
              <Button type="button" variant="ghost" disabled={action.busy} onClick={() => void action.run("/api/v1/admin/seo/baseline", undefined, "DELETE")}>
                {t("baselineClear")}
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                {ta("cancel")}
              </Button>
              <Button type="submit" disabled={action.busy || !isDay(form.day)}>
                {t("baselineSave")}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
