"use client";

import { EyeIcon, EyeOffIcon, InfoIcon, Loader2Icon, Trash2Icon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Link } from "@/i18n/navigation";
import type { AdminComment, AdminReport, CommentFilter, ModerationStatus } from "@/lib/admin";
import { categoryLabel } from "@/lib/categories";
import { api } from "@/lib/client/api";
import { formatDateTime } from "@/lib/format";
import {
  AdminPagination,
  FilterChip,
  FilterSelect,
  ListState,
  SearchBox,
  StatusBadge,
  useAction,
  useAdminError,
  useAdminList,
  type PanelProps,
} from "./shared";

const FILTERS: CommentFilter[] = ["queue", "hidden_pending", "reported", "visible", "hidden", "deleted", "all"];
const ACTIONS: { status: ModerationStatus; icon: typeof EyeIcon; label: "show" | "hide" | "delete" }[] = [
  { status: "visible", icon: EyeIcon, label: "show" },
  { status: "hidden", icon: EyeOffIcon, label: "hide" },
  { status: "deleted", icon: Trash2Icon, label: "delete" },
];

export function CommentsPanel({ params, update }: PanelProps) {
  const t = useTranslations("Admin");
  const locale = useLocale();
  const filter = FILTERS.find((f) => f === params.status) ?? "queue";
  const list = useAdminList<AdminComment>("/api/v1/admin/comments", {
    status: params.status,
    q: params.q,
    footprint: params.footprint,
    ip: params.ip,
    page: params.page,
    per_page: params.per_page,
  });
  const action = useAction(list.reload);
  const [selected, setSelected] = useState<number[]>([]);
  const [detail, setDetail] = useState<AdminComment | null>(null);
  const items = list.data?.items ?? [];
  const ids = items.map((c) => c.id);
  const picked = selected.filter((id) => ids.includes(id));
  const allPicked = ids.length > 0 && picked.length === ids.length;

  const moderate = async (targets: number[], status: ModerationStatus) => {
    if (await action.run("/api/v1/admin/comments", { ids: targets, status })) {
      setSelected((s) => s.filter((id) => !targets.includes(id)));
    }
  };
  const toggle = (id: number, on: boolean) => setSelected((s) => (on ? [...s, id] : s.filter((x) => x !== id)));

  const rowActions = (c: AdminComment) => (
    <div className="flex items-center justify-end gap-1">
      {ACTIONS.filter((a) => a.status !== c.status).map((a) => (
        <Button
          key={a.status}
          variant="ghost"
          size="icon-sm"
          aria-label={t(a.label)}
          title={t(a.label)}
          disabled={action.busy}
          onClick={() => moderate([c.id], a.status)}
          className={a.status === "deleted" ? "text-destructive" : undefined}
        >
          <a.icon />
        </Button>
      ))}
      <Button variant="ghost" size="icon-sm" aria-label={t("details")} title={t("details")} onClick={() => setDetail(c)}>
        <InfoIcon />
      </Button>
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect
          label={t("status")}
          value={filter}
          options={FILTERS.map((f) => ({ value: f, label: t(`filters.${f}`) }))}
          onChange={(v) => update({ status: v === "queue" ? undefined : v })}
        />
        <SearchBox value={params.q ?? ""} placeholder={t("searchComments")} onSearch={(q) => update({ q: q || undefined })} />
        {params.ip && <FilterChip label={t("filterIp", { ip: params.ip })} onClear={() => update({ ip: undefined })} />}
        {params.footprint && (
          <FilterChip
            label={t("filterFootprint", { footprint: params.footprint.slice(0, 8) })}
            onClear={() => update({ footprint: undefined })}
          />
        )}
        {list.loading && list.data && <Loader2Icon className="size-4 animate-spin text-muted-foreground" />}
      </div>

      {picked.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/40 px-3 py-2 text-sm">
          <span className="tabular-nums">{t("selected", { count: picked.length })}</span>
          {ACTIONS.map((a) => (
            <Button
              key={a.status}
              variant={a.status === "deleted" ? "destructive" : "outline"}
              size="sm"
              disabled={action.busy}
              onClick={() => moderate(picked, a.status)}
            >
              <a.icon />
              {t(a.label)}
            </Button>
          ))}
          <Button variant="ghost" size="sm" onClick={() => setSelected([])}>
            {t("unselect")}
          </Button>
        </div>
      )}
      {action.error && <p className="text-sm text-destructive">{action.error}</p>}

      <ListState loading={list.loading} error={list.error} empty={!items.length} onRetry={list.reload} />

      {items.length > 0 && (
        <>
          <div className="hidden rounded-xl border md:block">
            <Table className="table-fixed">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      aria-label={t("selectAll")}
                      checked={allPicked}
                      indeterminate={picked.length > 0 && !allPicked}
                      onCheckedChange={(on) => setSelected(on ? ids : [])}
                    />
                  </TableHead>
                  <TableHead>{t("colComment")}</TableHead>
                  <TableHead className="w-24 text-right">{t("colReports")}</TableHead>
                  <TableHead className="w-48">{t("colSource")}</TableHead>
                  <TableHead className="w-36">{t("colTime")}</TableHead>
                  <TableHead className="w-32 text-right">{t("colActions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((c) => (
                  <TableRow key={c.id} data-state={picked.includes(c.id) ? "selected" : undefined}>
                    <TableCell className="align-top">
                      <Checkbox
                        aria-label={t("select", { id: c.id })}
                        checked={picked.includes(c.id)}
                        onCheckedChange={(on) => toggle(c.id, on)}
                      />
                    </TableCell>
                    <TableCell className="align-top whitespace-normal">
                      <CommentBody c={c} />
                    </TableCell>
                    <TableCell className="text-right align-top tabular-nums">{c.report_count}</TableCell>
                    <TableCell className="align-top whitespace-normal">
                      <SourceLinks c={c} update={update} />
                    </TableCell>
                    <TableCell className="align-top text-muted-foreground tabular-nums">{formatDateTime(c.created_at, locale)}</TableCell>
                    <TableCell className="align-top">{rowActions(c)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <ul className="flex flex-col gap-2 md:hidden">
            {items.map((c) => (
              <li key={c.id} className="flex flex-col gap-2 rounded-xl border p-3">
                <div className="flex items-start gap-3">
                  <Checkbox
                    aria-label={t("select", { id: c.id })}
                    checked={picked.includes(c.id)}
                    onCheckedChange={(on) => toggle(c.id, on)}
                    className="mt-1"
                  />
                  <div className="min-w-0 flex-1">
                    <CommentBody c={c} />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="tabular-nums">{t("reportsCount", { count: c.report_count })}</span>
                  <span className="tabular-nums">{formatDateTime(c.created_at, locale)}</span>
                  <SourceLinks c={c} update={update} />
                </div>
                {rowActions(c)}
              </li>
            ))}
          </ul>

          {list.data && (
            <AdminPagination total={list.data.total} page={list.data.page} perPage={list.data.per_page} update={update} />
          )}
        </>
      )}

      <CommentDetail comment={detail} onClose={() => setDetail(null)} />
    </div>
  );
}

function CommentBody({ c }: { c: AdminComment }) {
  const t = useTranslations("Admin");
  const locale = useLocale();
  const name = (locale === "en" ? c.category_name_en : c.category_name_vi) ?? c.category;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <Link href={`/${c.phone_slug}`} className="font-medium tabular-nums underline-offset-4 hover:underline">
          {c.phone_display}
        </Link>
        <Badge variant="secondary" className="h-auto max-w-full whitespace-normal break-words">
          {categoryLabel(name, c.category_detail)}
        </Badge>
        <StatusBadge status={c.status} label={t.has(`commentStatus.${c.status}`) ? t(`commentStatus.${c.status}`) : c.status} />
        {c.is_anonymous ? <Badge variant="outline">{t("anonymous")}</Badge> : null}
        <span className="truncate text-muted-foreground">{c.user_email ?? c.username}</span>
      </div>
      <p className="line-clamp-3 text-sm break-words whitespace-pre-line">{c.content}</p>
    </div>
  );
}

function SourceLinks({ c, update }: { c: AdminComment; update: PanelProps["update"] }) {
  const t = useTranslations("Admin");
  return (
    <div className="flex flex-col items-start gap-0.5 text-xs">
      <button
        type="button"
        className="max-w-full truncate font-mono text-muted-foreground hover:text-foreground hover:underline"
        title={c.ip}
        onClick={() => update({ ip: c.ip, footprint: undefined, status: "all" })}
      >
        {c.ip} · {t("sameIp", { count: c.same_ip })}
      </button>
      <button
        type="button"
        className="max-w-full truncate font-mono text-muted-foreground hover:text-foreground hover:underline"
        title={c.footprint}
        onClick={() => update({ footprint: c.footprint, ip: undefined, status: "all" })}
      >
        {c.footprint.slice(0, 8)} · {t("sameFootprint", { count: c.same_footprint })}
      </button>
    </div>
  );
}

function CommentDetail({ comment, onClose }: { comment: AdminComment | null; onClose: () => void }) {
  const t = useTranslations("Admin");
  const locale = useLocale();
  const errorMessage = useAdminError();
  const [state, setState] = useState<{ id: number; reports: AdminReport[] | null; error: string | null } | null>(null);
  const id = comment?.id;

  useEffect(() => {
    if (!id) return;
    let alive = true;
    api<AdminReport[]>(`/api/v1/admin/comments/${id}/reports`)
      .then((reports) => alive && setState({ id, reports, error: null }))
      .catch((err) => alive && setState({ id, reports: null, error: errorMessage(err) }));
    return () => {
      alive = false;
    };
  }, [id, errorMessage]);

  const current = state && state.id === id ? state : null;
  const rows: [string, string | null][] = comment
    ? [
        [t("user"), comment.user_email ?? t("anonymous")],
        [t("ip"), comment.ip],
        [t("country"), comment.country],
        [t("footprint"), comment.footprint],
        [t("deviceId"), comment.device_id],
        [t("browser"), [comment.browser, comment.browser_version].filter(Boolean).join(" ") || null],
        [t("os"), comment.os],
        [t("userAgent"), comment.user_agent || null],
      ]
    : [];

  return (
    <Dialog open={comment !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
        {comment && (
          <>
            <DialogHeader>
              <DialogTitle>{t("detailTitle", { id: comment.id })}</DialogTitle>
            </DialogHeader>
            <CommentBody c={comment} />
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              {rows.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 font-mono text-xs leading-5 break-all">{value ?? "—"}</dd>
                </div>
              ))}
              {comment.api_key_id && (
                <div className="contents">
                  <dt className="text-muted-foreground">API</dt>
                  <dd>{t("apiKey", { id: comment.api_key_id })}</dd>
                </div>
              )}
            </dl>
            {comment.moderated_at && (
              <p className="text-xs text-muted-foreground">
                {t("moderated", { who: comment.moderated_by_email ?? "—", at: formatDateTime(comment.moderated_at, locale) })}
              </p>
            )}
            <h3 className="font-medium">{t("reportsTitle")}</h3>
            {!current && <Loader2Icon className="size-4 animate-spin text-muted-foreground" />}
            {current?.error && <p className="text-sm text-destructive">{current.error}</p>}
            {current?.reports && !current.reports.length && <p className="text-sm text-muted-foreground">{t("noReports")}</p>}
            {current?.reports && current.reports.length > 0 && (
              <ul className="flex flex-col gap-2">
                {current.reports.map((r) => (
                  <li key={r.id} className="flex flex-col gap-1 rounded-lg border p-2 text-sm">
                    <p className="break-words">{r.reason ?? <span className="text-muted-foreground">{t("noReason")}</span>}</p>
                    <p className="font-mono text-xs break-all text-muted-foreground">
                      {formatDateTime(r.created_at, locale)} · {r.ip}
                      {r.country ? ` (${r.country})` : ""} · {r.footprint.slice(0, 8)}
                      {r.user_email ? ` · ${r.user_email}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
