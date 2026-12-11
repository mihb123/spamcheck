"use client";

import { useTranslations } from "next-intl";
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

export function LocaleBadge({ locale }: { locale: string }) {
  if (locale !== "en") return null;
  return (
    <Badge variant="secondary" className="uppercase">
      {locale}
    </Badge>
  );
}
