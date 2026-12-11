import { getTranslations } from "next-intl/server";
import { riskLevel, type RiskLevel } from "@/lib/categories";
import { cn } from "@/lib/utils";

export const RISK_TEXT: Record<RiskLevel, string> = {
  none: "text-muted-foreground",
  low: "text-risk-low",
  medium: "text-risk-medium",
  high: "text-risk-high",
};

const RISK_BG: Record<RiskLevel, string> = {
  none: "bg-muted",
  low: "bg-risk-low/10",
  medium: "bg-risk-medium/10",
  high: "bg-risk-high/10",
};

export async function RiskBadge({ score, comments, className }: { score: number; comments: number; className?: string }) {
  const t = await getTranslations("Risk");
  const level = riskLevel(score, comments);
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap",
        RISK_TEXT[level],
        RISK_BG[level],
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {t(level)}
      {level !== "none" && <span className="tabular-nums opacity-80">· {score}</span>}
    </span>
  );
}
