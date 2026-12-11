import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export async function Pagination({
  pathname,
  page,
  hasNext,
  query = {},
}: {
  pathname: string;
  page: number;
  hasNext: boolean;
  query?: Record<string, string>;
}) {
  if (page === 1 && !hasNext) return null;
  const t = await getTranslations("List");
  const href = (p: number) => ({ pathname, query: p > 1 ? { ...query, page: String(p) } : query });
  return (
    <nav className="flex items-center justify-between gap-2 pt-2" aria-label={t("page", { page })}>
      {page > 1 ? (
        <Link href={href(page - 1)} rel="prev" className={buttonVariants({ variant: "outline", size: "lg" })}>
          <ChevronLeftIcon data-icon="inline-start" />
          {t("prev")}
        </Link>
      ) : (
        <span />
      )}
      <span className="text-sm text-muted-foreground">{t("page", { page })}</span>
      {hasNext ? (
        <Link href={href(page + 1)} rel="next" className={buttonVariants({ variant: "outline", size: "lg" })}>
          {t("next")}
          <ChevronRightIcon data-icon="inline-end" />
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
