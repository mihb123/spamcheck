"use client";

import { BanIcon, LockIcon, LockOpenIcon, Loader2Icon, MessageSquareTextIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Link } from "@/i18n/navigation";
import type { AdminPhone, PhoneFilter, PhoneStatus } from "@/lib/admin";
import { formatDateTime } from "@/lib/format";
import { AdminPagination, FilterSelect, ListState, SearchBox, StatusBadge, useAction, useAdminList, type PanelProps } from "./shared";

const FILTERS: PhoneFilter[] = ["blocked", "locked", "takedown", "active", "all"];
const ACTIONS: { status: PhoneStatus; icon: typeof LockIcon; label: "unlock" | "lock" | "takedown" }[] = [
  { status: "active", icon: LockOpenIcon, label: "unlock" },
  { status: "locked", icon: LockIcon, label: "lock" },
  { status: "takedown", icon: BanIcon, label: "takedown" },
];

export function PhonesPanel({ params, update, viewComments }: PanelProps & { viewComments: (e164: string) => void }) {
  const t = useTranslations("Admin");
  const locale = useLocale();
  const filter = FILTERS.find((f) => f === params.status) ?? "blocked";
  const list = useAdminList<AdminPhone, { lookup: string | null }>("/api/v1/admin/phones", {
    status: params.status,
    q: params.q,
    page: params.page,
    per_page: params.per_page,
  });
  const action = useAction(list.reload);
  const items = list.data?.items ?? [];
  const lookup = list.data?.lookup ?? null;
  const missing = lookup !== null && !items.length && !list.loading;

  const setStatus = (slug: string, status: PhoneStatus) => action.run(`/api/v1/admin/phones/${encodeURIComponent(slug)}`, { status });

  const buttons = (slug: string, current: string | null, e164?: string) => (
    <div className="flex flex-wrap justify-end gap-1">
      {e164 && (
        <Button variant="ghost" size="icon-sm" aria-label={t("viewComments")} title={t("viewComments")} onClick={() => viewComments(e164)}>
          <MessageSquareTextIcon />
        </Button>
      )}
      {ACTIONS.filter((a) => a.status !== (current ?? "active")).map((a) => (
        <Button
          key={a.status}
          variant={a.status === "takedown" ? "destructive" : "outline"}
          size="sm"
          disabled={action.busy}
          onClick={() => setStatus(slug, a.status)}
        >
          <a.icon />
          {t(a.label)}
        </Button>
      ))}
    </div>
  );
  const statusBadge = (p: AdminPhone) => <StatusBadge status={p.status} label={t(`phoneStatus.${p.status as PhoneStatus}`)} />;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {!params.q && (
          <FilterSelect
            label={t("status")}
            value={filter}
            options={FILTERS.map((f) => ({ value: f, label: t(`filters.${f}`) }))}
            onChange={(v) => update({ status: v === "blocked" ? undefined : v })}
          />
        )}
        <SearchBox value={params.q ?? ""} placeholder={t("searchPhones")} onSearch={(q) => update({ q: q || undefined })} />
        {list.loading && list.data && <Loader2Icon className="size-4 animate-spin text-muted-foreground" />}
      </div>
      {action.error && <p className="text-sm text-destructive">{action.error}</p>}

      {missing ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm">
          <span className="text-muted-foreground">{t("notInDb", { phone: params.q ?? lookup })}</span>
          {buttons(lookup, null)}
        </div>
      ) : (
        <ListState loading={list.loading} error={list.error} empty={!items.length} onRetry={list.reload} />
      )}

      {items.length > 0 && (
        <>
          <div className="hidden rounded-xl border md:block">
            <Table className="table-fixed">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("colPhone")}</TableHead>
                  <TableHead className="w-32">{t("status")}</TableHead>
                  <TableHead className="w-32 text-right">{t("colComments")}</TableHead>
                  <TableHead className="w-24 text-right">{t("colReports")}</TableHead>
                  <TableHead className="w-20 text-right">{t("colRisk")}</TableHead>
                  <TableHead className="w-36">{t("colUpdated")}</TableHead>
                  <TableHead className="w-80 text-right">{t("colActions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell><PhoneLink p={p} /></TableCell>
                    <TableCell>{statusBadge(p)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {p.comment_count}
                      {p.hidden_count > 0 && <span className="text-muted-foreground"> · {t("hiddenCount", { count: p.hidden_count })}</span>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{p.report_count}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.risk_score}</TableCell>
                    <TableCell className="text-muted-foreground tabular-nums">{formatDateTime(p.updated_at, locale)}</TableCell>
                    <TableCell>{buttons(p.phone_slug, p.status, p.e164)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <ul className="flex flex-col gap-2 md:hidden">
            {items.map((p) => (
              <li key={p.id} className="flex flex-col gap-2 rounded-xl border p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <PhoneLink p={p} />
                  {statusBadge(p)}
                </div>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {t("colComments")}: {p.comment_count}
                  {p.hidden_count > 0 && ` (${t("hiddenCount", { count: p.hidden_count })})`} · {t("colReports")}: {p.report_count} ·{" "}
                  {t("colRisk")}: {p.risk_score}
                </p>
                {buttons(p.phone_slug, p.status, p.e164)}
              </li>
            ))}
          </ul>

          {list.data && (
            <AdminPagination total={list.data.total} page={list.data.page} perPage={list.data.per_page} update={update} />
          )}
        </>
      )}
    </div>
  );
}

function PhoneLink({ p }: { p: AdminPhone }) {
  return (
    <Link href={`/${p.phone_slug}`} className="font-medium tabular-nums underline-offset-4 hover:underline">
      {p.phone_display}
    </Link>
  );
}
