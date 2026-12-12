"use client";

import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ArticleStatus } from "./types";

const TONE: Record<ArticleStatus, string> = {
  review: "border-warning/50 text-warning",
  revising: "border-warning/50 text-warning",
  published: "border-success/40 text-success",
  rejected: "text-muted-foreground",
};

export function ArticleStatusBadge({ status }: { status: ArticleStatus }) {
  const t = useTranslations("Admin.articles.status");
  return (
    <Badge variant="outline" className={cn("whitespace-nowrap", TONE[status])}>
      {t(status)}
    </Badge>
  );
}

export function CategoryBadge({ article }: { article: { category_vi: string | null; category_en: string | null } }) {
  const t = useTranslations("Admin.articles.categories");
  const locale = useLocale();
  const name = locale === "en" ? article.category_en : article.category_vi;
  return (
    <Badge variant={name ? "secondary" : "outline"} className={cn("max-w-full", !name && "border-warning/50 text-warning")} title={name ?? undefined}>
      <span className="truncate">{name ?? t("none")}</span>
    </Badge>
  );
}

export function LocaleBadge({ locale }: { locale: string }) {
  if (locale !== "en") return null;
  return (
    <Badge variant="secondary" className="uppercase">
      {locale}
    </Badge>
  );
}
