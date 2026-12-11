"use client";

import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import { formatDay } from "@/lib/seo/days";
import { cn } from "@/lib/utils";
import { FilterSelect, ListState, useAdminData, type PanelProps } from "../shared";
import { formatter } from "./metrics";
import type { Overview } from "./seo-panel";

type Inspection = { verdict: string; coverage: string | null; last_crawl: string | null };
type AuditItem = {
  url: string;
  kind: string;
  group: string;
  expect_index: boolean;
  status: number;
  ms: number;
  bytes: number;
  title: string | null;
  title_len: number;
  desc_len: number;
  hreflang: number;
  jsonld: number;
  noindex: boolean;
  issues: string[];
  error?: string;
  google?: Inspection | null;
  google_error?: string;
};
type AuditData = { day: string | null; updated_at: number | null; items: AuditItem[] };

function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    return decodeURIComponent(u.pathname) + u.search;
  } catch {
    return url;
  }
}

export function SeoAudit({ overview, day, update }: { overview: Overview; day?: string; update: PanelProps["update"] }) {
  const t = useTranslations("Admin.seo");
  const locale = useLocale();
  const fmt = formatter(locale);
  const days = overview.snapshot_days;
  const selected = day && days.includes(day) ? day : days[0];
  const data = useAdminData<AuditData>("/api/v1/admin/seo/audit", { day: selected });
  const items = data.data?.items ?? [];
  const baseDay = overview.baseline?.day;

  const issueBadges = (i: AuditItem) =>
    i.issues.length ? (
      <div className="flex flex-wrap gap-1">
        {i.issues.map((code) => (
          <Badge key={code} variant="outline" className="border-warning/50 text-warning" title={code === "fetch_error" ? i.error : undefined}>
            {t.has(`issue.${code}`) ? t(`issue.${code}`) : code}
          </Badge>
        ))}
      </div>
    ) : (
      <Badge variant="outline" className="border-success/40 text-success">
        {t("issueNone")}
      </Badge>
    );

  const google = (i: AuditItem) =>
    i.google ? (
      <span className={cn(i.google.verdict === "PASS" ? "text-success" : "text-warning")} title={i.google.last_crawl ?? undefined}>
        {i.google.coverage ?? i.google.verdict}
      </span>
    ) : i.google_error ? (
      <span className="text-destructive" title={i.google_error}>
        {t("sourceState.error")}
      </span>
    ) : (
      <span className="text-muted-foreground">—</span>
    );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {days.length > 0 && (
          <FilterSelect
            label={t("snapshotDay")}
            value={selected}
            options={days.map((d) => ({
              value: d,
              label: `${formatDay(d, locale)}${d === baseDay ? ` · ${t("baselineTag")}` : ""}`,
            }))}
            onChange={(v) => update({ day: v === days[0] ? undefined : v }, true)}
          />
        )}
        {data.data?.updated_at && (
          <span className="text-xs text-muted-foreground">{t("auditAt", { at: formatDateTime(data.data.updated_at, locale) })}</span>
        )}
      </div>

      {!days.length ? (
        <p className="rounded-xl border p-4 text-sm text-muted-foreground">{t("noSnapshot")}</p>
      ) : (
        <ListState loading={data.loading} error={data.error} empty={!items.length} onRetry={data.reload} />
      )}

      {items.length > 0 && (
        <>
          <div className="hidden rounded-xl border md:block">
            <Table className="table-fixed">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("colPage")}</TableHead>
                  <TableHead className="w-16 text-right">HTTP</TableHead>
                  <TableHead className="w-20 text-right">{t("colTime")}</TableHead>
                  <TableHead className="w-28 text-right">{t("colTitleDesc")}</TableHead>
                  <TableHead className="w-44">Google</TableHead>
                  <TableHead className="w-[32%]">{t("colIssues")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((i) => (
                  <TableRow key={i.url}>
                    <TableCell>
                      <a href={i.url} target="_blank" rel="noreferrer" className="block truncate font-mono text-xs underline-offset-4 hover:underline" title={i.title ?? i.url}>
                        {shortUrl(i.url)}
                      </a>
                      <span className="text-xs text-muted-foreground">{t(`groupName.${i.group}`)}</span>
                    </TableCell>
                    <TableCell className={cn("text-right tabular-nums", i.status !== 200 && "text-destructive")}>{i.status || "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmt(i.ms, "ms")}</TableCell>
                    <TableCell className="text-right text-xs tabular-nums text-muted-foreground">
                      {i.kind === "page" ? `${i.title_len} / ${i.desc_len}` : "—"}
                    </TableCell>
                    <TableCell className="truncate text-xs">{google(i)}</TableCell>
                    <TableCell>{issueBadges(i)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <ul className="flex flex-col gap-2 md:hidden">
            {items.map((i) => (
              <li key={i.url} className="flex flex-col gap-2 rounded-xl border p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <a href={i.url} target="_blank" rel="noreferrer" className="min-w-0 truncate font-mono text-xs underline-offset-4 hover:underline">
                    {shortUrl(i.url)}
                  </a>
                  <span className={cn("shrink-0 tabular-nums", i.status !== 200 && "text-destructive")}>{i.status || "—"}</span>
                </div>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {t(`groupName.${i.group}`)} · {fmt(i.ms, "ms")}
                  {i.kind === "page" && ` · ${t("colTitleDesc")}: ${i.title_len} / ${i.desc_len}`}
                </p>
                <div className="text-xs">Google: {google(i)}</div>
                {issueBadges(i)}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
