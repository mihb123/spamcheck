import { getLocale, getTranslations } from "next-intl/server";
import { RiskBadge } from "@/components/risk-badge";
import { Link } from "@/i18n/navigation";
import { getCatalog } from "@/lib/call-types";
import { typeIndex, typeName } from "@/lib/categories";
import { formatDate } from "@/lib/format";
import { phoneFromE164, phonePath } from "@/lib/phone";
import type { PhoneRow } from "@/lib/phones";

export async function PhoneList({ rows }: { rows: PhoneRow[] }) {
  const locale = await getLocale();
  const t = await getTranslations("Phone");
  const index = typeIndex(await getCatalog());
  return (
    <ul className="divide-y rounded-xl border">
      {rows.map((row) => {
        const phone = phoneFromE164(row.e164);
        if (!phone) return null;
        return (
          <li key={row.id}>
            <Link
              href={phonePath(phone)}
              className="flex flex-col gap-1.5 px-4 py-3 transition-colors hover:bg-muted/60 sm:flex-row sm:items-center sm:gap-4"
            >
              <span className="font-mono text-base font-medium tabular-nums sm:w-44">{phone.display}</span>
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                {row.top_category && <span className="text-foreground">{typeName(index, row.top_category, locale)}</span>}
                <span>{t("reports", { count: row.report_count })}</span>
                {row.last_reported_at && <span className="text-subtle">{formatDate(row.last_reported_at, locale)}</span>}
              </span>
              <RiskBadge score={row.risk_score} comments={row.comment_count} className="self-start sm:self-center" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
