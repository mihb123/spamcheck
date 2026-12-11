"use client";

import { Loader2Icon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import { AdminPagination, FilterSelect, ListState, SearchBox, useAdminList, type PanelProps } from "../shared";
import { ArticleStatusBadge, LocaleBadge } from "./article-status";
import type { ArticleFilter, ArticleItem } from "./types";

const FILTERS: ArticleFilter[] = ["active", "review", "revising", "published", "rejected", "all"];

export function ArticleList({ params, update }: PanelProps) {
  const t = useTranslations("Admin.articles");
  const locale = useLocale();
  const filter = FILTERS.find((f) => f === params.status) ?? "active";
  const list = useAdminList<ArticleItem>("/api/v1/admin/articles", {
    status: filter,
    q: params.q,
    page: params.page,
    per_page: params.per_page,
  });
  const items = list.data?.items ?? [];
  const open = (id: number) => update({ id: String(id) }, true);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect
          label={t("colStatus")}
          value={filter}
          options={FILTERS.map((f) => ({ value: f, label: t(`filters.${f}`) }))}
          onChange={(v) => update({ status: v === "active" ? undefined : v })}
        />
        <SearchBox value={params.q ?? ""} placeholder={t("searchPlaceholder")} onSearch={(q) => update({ q: q || undefined })} />
        {list.loading && list.data && <Loader2Icon className="size-4 animate-spin text-muted-foreground" />}
      </div>
      <ListState loading={list.loading} error={list.error} empty={!items.length} onRetry={list.reload} />

      {items.length > 0 && (
        <>
          <div className="hidden rounded-xl border md:block">
            <Table className="table-fixed">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("colTitle")}</TableHead>
                  <TableHead className="w-32">{t("colStatus")}</TableHead>
                  <TableHead className="w-16 text-right">{t("colRevision")}</TableHead>
                  <TableHead className="w-32 text-right">{t("colOpen")}</TableHead>
                  <TableHead className="w-36">{t("colUpdated")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((a) => (
                  <TableRow key={a.id} className="cursor-pointer" onClick={() => open(a.id)}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <LocaleBadge locale={a.locale} />
                        <button type="button" className="truncate text-left font-medium underline-offset-4 hover:underline" onClick={() => open(a.id)}>
                          {a.title}
                        </button>
                      </div>
                    </TableCell>
                    <TableCell>
                      <ArticleStatusBadge status={a.status} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{a.revision}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.open_comments}</TableCell>
                    <TableCell className="text-muted-foreground tabular-nums">{formatDateTime(a.updated_at, locale)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <ul className="flex flex-col gap-2 md:hidden">
            {items.map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => open(a.id)} className="flex w-full flex-col gap-2 rounded-xl border p-3 text-left text-sm">
                  <span className="flex items-center gap-2">
                    <LocaleBadge locale={a.locale} />
                    <span className="font-medium">{a.title}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <ArticleStatusBadge status={a.status} />
                    <span>{t("revisionShort", { n: a.revision })}</span>
                    {a.open_comments > 0 && <span>{t("openComments", { count: a.open_comments })}</span>}
                    <span className="tabular-nums">{formatDateTime(a.updated_at, locale)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>

          {list.data && <AdminPagination total={list.data.total} page={list.data.page} perPage={list.data.per_page} update={update} />}
        </>
      )}
    </div>
  );
}
