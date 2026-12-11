"use client";

import { ArrowDownIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { FilterSelect, ListState, useAdminData, type PanelProps } from "../shared";
import { compare, formatter, type Fmt } from "./metrics";
import type { Baseline, Overview, SeoRange } from "./seo-panel";

type Stat = { clicks: number; impressions: number; ctr: number; position: number };
type GscRow = Stat & { key: string; baseline: Stat | null };
type GscData = { configured: boolean; baseline: Baseline | null; items: GscRow[] };
type Col = { key: keyof Stat; fmt: Fmt; better: "up" | "down" };

const COLS: Col[] = [
  { key: "clicks", fmt: "int", better: "up" },
  { key: "impressions", fmt: "int", better: "up" },
  { key: "ctr", fmt: "pct", better: "up" },
  { key: "position", fmt: "dec", better: "down" },
];
const TONE = { good: "text-success", bad: "text-destructive", neutral: "text-muted-foreground" } as const;

function shortKey(key: string, dim: string): string {
  if (dim !== "page") return key;
  try {
    return decodeURIComponent(new URL(key).pathname);
  } catch {
    return key;
  }
}

export function SeoGsc({
  range,
  overview,
  dimension,
  update,
}: {
  range: SeoRange;
  overview: Overview;
  dimension?: string;
  update: PanelProps["update"];
}) {
  const t = useTranslations("Admin.seo");
  const locale = useLocale();
  const fmt = formatter(locale);
  const dim = dimension === "page" ? "page" : "query";
  const [sort, setSort] = useState<keyof Stat>("clicks");
  const data = useAdminData<GscData>("/api/v1/admin/seo/gsc", { ...range, dimension: dim });
  const rows = (data.data?.items ?? []).toSorted((a, b) => (sort === "position" ? a.position - b.position : b[sort] - a[sort]));
  const hasBase = rows.some((r) => r.baseline);

  if (!overview.gsc.configured) return <p className="rounded-xl border p-4 text-sm text-muted-foreground">{t("gscHint")}</p>;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect
          label={t("gscDimension")}
          value={dim}
          options={(["query", "page"] as const).map((v) => ({ value: v, label: t(`dim.${v}`) }))}
          onChange={(v) => update({ dim: v === "query" ? undefined : v }, true)}
        />
        <span className="text-xs text-muted-foreground">{t("gscNote", { property: overview.gsc.property })}</span>
      </div>
      <ListState loading={data.loading} error={data.error} empty={!rows.length} onRetry={data.reload} />
      {rows.length > 0 && (
        <div className="rounded-xl border">
          <Table className="table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead>{t(`dim.${dim}`)}</TableHead>
                {COLS.map((c) => (
                  <TableHead key={c.key} className="w-28 text-right sm:w-36">
                    <button
                      type="button"
                      onClick={() => setSort(c.key)}
                      className={cn("inline-flex items-center gap-1 hover:text-foreground", sort === c.key && "text-foreground")}
                    >
                      {t(`gscCol.${c.key}`)}
                      {sort === c.key && <ArrowDownIcon className="size-3" />}
                    </button>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.key}>
                  <TableCell className="truncate" title={r.key}>
                    {shortKey(r.key, dim)}
                  </TableCell>
                  {COLS.map((c) => {
                    const cmp = r.baseline ? compare(r[c.key], r.baseline[c.key] || null, c.better) : null;
                    return (
                      <TableCell key={c.key} className="text-right tabular-nums">
                        <div>{fmt(r[c.key], c.fmt)}</div>
                        {hasBase && (
                          <div className={cn("text-xs", cmp ? TONE[cmp.tone] : "text-muted-foreground")}>
                            {cmp ? fmt(cmp.diff, c.fmt, true) : t("newRow")}
                          </div>
                        )}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
