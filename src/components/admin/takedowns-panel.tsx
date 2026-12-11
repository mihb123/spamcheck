"use client";

import { CheckIcon, Loader2Icon, XIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Link } from "@/i18n/navigation";
import type { AdminTakedown, TakedownFilter } from "@/lib/admin";
import { formatDateTime } from "@/lib/format";
import { AdminPagination, FilterSelect, ListState, SearchBox, StatusBadge, useAction, useAdminList, type PanelProps } from "./shared";

const FILTERS: TakedownFilter[] = ["pending", "pending_email", "approved", "rejected", "all"];

type Review = { item: AdminTakedown; action: "approve" | "reject" };

export function TakedownsPanel({ params, update }: PanelProps) {
  const t = useTranslations("Admin");
  const locale = useLocale();
  const filter = FILTERS.find((f) => f === params.status) ?? "pending";
  const list = useAdminList<AdminTakedown>("/api/v1/admin/takedowns", {
    status: params.status,
    q: params.q,
    page: params.page,
    per_page: params.per_page,
  });
  const action = useAction(list.reload);
  const [review, setReview] = useState<Review | null>(null);
  const [note, setNote] = useState("");
  const items = list.data?.items ?? [];

  const open = (item: AdminTakedown, kind: Review["action"]) => {
    setNote("");
    setReview({ item, action: kind });
  };
  const submit = async () => {
    if (!review) return;
    if (await action.run(`/api/v1/admin/takedowns/${review.item.id}`, { action: review.action, note: note.trim() || undefined })) {
      setReview(null);
    }
  };

  const status = (x: AdminTakedown) => <StatusBadge status={x.status} label={t(`takedownStatus.${x.status as TakedownFilter & string}`)} />;
  const phoneCell = (x: AdminTakedown) => (
    <div className="flex flex-col gap-1">
      <Link href={`/${x.phone_slug}`} className="font-medium tabular-nums underline-offset-4 hover:underline">
        {x.phone_display}
      </Link>
      <StatusBadge status={x.phone_status ?? "none"} label={t(`phoneStatus.${x.phone_status ?? "none"}`)} />
    </div>
  );
  const reviewed = (x: AdminTakedown) =>
    x.reviewed_at ? (
      <p className="text-xs text-muted-foreground">
        {t("reviewed", { who: x.reviewed_by_email ?? "—", at: formatDateTime(x.reviewed_at, locale) })}
        {x.admin_note ? ` · ${x.admin_note}` : ""}
      </p>
    ) : null;
  const actions = (x: AdminTakedown) =>
    x.status === "pending" ? (
      <div className="flex justify-end gap-1">
        <Button size="sm" variant="destructive" disabled={action.busy} onClick={() => open(x, "approve")}>
          <CheckIcon />
          {t("approve")}
        </Button>
        <Button size="sm" variant="outline" disabled={action.busy} onClick={() => open(x, "reject")}>
          <XIcon />
          {t("reject")}
        </Button>
      </div>
    ) : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect
          label={t("status")}
          value={filter}
          options={FILTERS.map((f) => ({ value: f, label: t(`filters.${f}`) }))}
          onChange={(v) => update({ status: v === "pending" ? undefined : v })}
        />
        <SearchBox value={params.q ?? ""} placeholder={t("searchTakedowns")} onSearch={(q) => update({ q: q || undefined })} />
        {list.loading && list.data && <Loader2Icon className="size-4 animate-spin text-muted-foreground" />}
      </div>
      {action.error && !review && <p className="text-sm text-destructive">{action.error}</p>}

      <ListState loading={list.loading} error={list.error} empty={!items.length} onRetry={list.reload} />

      {items.length > 0 && (
        <>
          <div className="hidden rounded-xl border md:block">
            <Table className="table-fixed">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-40">{t("colPhone")}</TableHead>
                  <TableHead>{t("colReason")}</TableHead>
                  <TableHead className="w-56">{t("colEmail")}</TableHead>
                  <TableHead className="w-36">{t("colTime")}</TableHead>
                  <TableHead className="w-36">{t("status")}</TableHead>
                  <TableHead className="w-52 text-right">{t("colActions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((x) => (
                  <TableRow key={x.id}>
                    <TableCell className="align-top">{phoneCell(x)}</TableCell>
                    <TableCell className="align-top whitespace-normal">
                      <p className="line-clamp-4 text-sm break-words whitespace-pre-line">{x.reason}</p>
                      {reviewed(x)}
                    </TableCell>
                    <TableCell className="truncate align-top" title={x.email}>
                      {x.email}
                      <p className="truncate font-mono text-xs text-muted-foreground">
                        {x.ip}
                        {x.country ? ` (${x.country})` : ""}
                      </p>
                    </TableCell>
                    <TableCell className="align-top text-muted-foreground tabular-nums">{formatDateTime(x.created_at, locale)}</TableCell>
                    <TableCell className="align-top">{status(x)}</TableCell>
                    <TableCell className="align-top">{actions(x)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <ul className="flex flex-col gap-2 md:hidden">
            {items.map((x) => (
              <li key={x.id} className="flex flex-col gap-2 rounded-xl border p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  {phoneCell(x)}
                  {status(x)}
                </div>
                <p className="break-words whitespace-pre-line">{x.reason}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {x.email} · {formatDateTime(x.created_at, locale)}
                </p>
                {reviewed(x)}
                {actions(x)}
              </li>
            ))}
          </ul>

          {list.data && (
            <AdminPagination total={list.data.total} page={list.data.page} perPage={list.data.per_page} update={update} />
          )}
        </>
      )}

      <AlertDialog open={review !== null} onOpenChange={(o) => !o && setReview(null)}>
        <AlertDialogContent>
          {review && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {t(review.action === "approve" ? "approveTitle" : "rejectTitle", { phone: review.item.phone_display })}
                </AlertDialogTitle>
                {review.action === "approve" && <AlertDialogDescription>{t("approveDescription")}</AlertDialogDescription>}
              </AlertDialogHeader>
              <Field>
                <FieldLabel htmlFor="takedown-note">{t("note")}</FieldLabel>
                <Textarea id="takedown-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className="text-base md:text-sm" />
              </Field>
              {action.error && <p className="text-sm text-destructive">{action.error}</p>}
              <AlertDialogFooter>
                <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
                <Button variant={review.action === "approve" ? "destructive" : "default"} disabled={action.busy} onClick={submit}>
                  {action.busy && <Loader2Icon className="animate-spin" />}
                  {t(review.action)}
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
