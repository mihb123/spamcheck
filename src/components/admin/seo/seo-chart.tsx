"use client";

import { useLocale, useTranslations } from "next-intl";
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { formatDay } from "@/lib/seo/days";
import { formatter, type Kpi, type SeriesPoint } from "./metrics";

export default function SeoChart({
  series,
  kpi,
  baselineValue,
  baselineDay,
}: {
  series: SeriesPoint[];
  kpi: Kpi;
  baselineValue: number | null;
  baselineDay: string | null;
}) {
  const t = useTranslations("Admin.seo");
  const locale = useLocale();
  const fmt = formatter(locale);
  const data = series.map((p) => ({ day: p.day, value: p.m[kpi.key] ?? null }));
  const hasData = data.some((d) => d.value != null);
  const config: ChartConfig = { value: { label: t(`metric.${kpi.key}`), color: "var(--chart-current)" } };
  const short = (day: string) => formatDay(day, locale).slice(0, 5);
  const inRange = baselineDay && series.length && baselineDay >= series[0].day && baselineDay <= series[series.length - 1].day;

  if (!hasData) return <p className="flex h-64 items-center justify-center text-sm text-muted-foreground">{t("chartEmpty")}</p>;

  return (
    <ChartContainer config={config} className="aspect-auto h-64 w-full">
      <LineChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={short} />
        <YAxis
          width={56}
          tickLine={false}
          axisLine={false}
          reversed={kpi.key === "gsc.position"}
          domain={["auto", "auto"]}
          tickFormatter={(v: number) => fmt(v, kpi.fmt)}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => formatDay(String(payload?.[0]?.payload?.day ?? ""), locale)}
              formatter={(v) => fmt(typeof v === "number" ? v : null, kpi.fmt)}
            />
          }
        />
        {baselineValue != null && (
          <ReferenceLine
            y={baselineValue}
            stroke="var(--chart-baseline)"
            strokeDasharray="4 4"
            label={{ value: t("chartBaseline"), position: "insideTopLeft", fill: "var(--chart-baseline)", fontSize: 11 }}
          />
        )}
        {inRange && <ReferenceLine x={baselineDay} stroke="var(--chart-baseline)" strokeDasharray="2 3" />}
        <Line dataKey="value" type="monotone" stroke="var(--color-value)" strokeWidth={2} dot={false} connectNulls />
      </LineChart>
    </ChartContainer>
  );
}
