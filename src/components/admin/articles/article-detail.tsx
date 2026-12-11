"use client";

import { ArrowLeftIcon, CheckIcon, ExternalLinkIcon, LanguagesIcon, Loader2Icon, PencilIcon, SendIcon, XIcon } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useRef, useState } from "react";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client/api";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ListState, TextField, useAdminData, useAdminError } from "../shared";
import { ArticleStatusBadge, LocaleBadge } from "./article-status";
import { CommentsColumn } from "./comments-column";
import { MarkdownView } from "./markdown-view";
import type { ArticleDetail } from "./types";

const MAX_QUOTE = 2000;

function useMutate(reload: () => void) {
  const errorMessage = useAdminError();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(
    async <T,>(path: string, body?: unknown, method = "POST"): Promise<T | null> => {
      setBusy(true);
      setError(null);
      try {
        const res = await api<T>(path, { method, body });
        reload();
        return res ?? ({} as T);
      } catch (err) {
        setError(errorMessage(err));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [reload, errorMessage],
  );
  return { busy, error, run, setError };
}

type Draft = { title: string; description: string; content_md: string };

export function ArticleDetailView({ id, onBack, onOpen }: { id: number; onBack: () => void; onOpen: (id: number) => void }) {
  const t = useTranslations("Admin.articles");
  const tAdmin = useTranslations("Admin");
  const locale = useLocale();
  const data = useAdminData<ArticleDetail>(`/api/v1/admin/articles/${id}`, {});
  const act = useMutate(data.reload);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [viewRev, setViewRev] = useState<number | null>(null);
  const [confirmReject, setConfirmReject] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [selection, setSelection] = useState("");
  const [quote, setQuote] = useState("");
  const bodyRef = useRef<HTMLDivElement>(null);

  const detail = data.data;
  const article = detail?.article;
  const comments = detail?.comments ?? [];
  const jobs = detail?.jobs ?? [];
  const openCount = comments.filter((c) => c.status === "open").length;
  const busyJob = jobs.some((j) => j.status === "pending" || j.status === "running");
  const hasEn = (detail?.related ?? []).some((r) => r.locale === "en");
  const revision = viewRev !== null ? detail?.revisions.find((r) => r.revision === viewRev) : null;
  const shown = revision ?? article;
  const publicPath = article ? (article.locale === "en" ? `/en/bai-viet/${article.slug}` : `/bai-viet/${article.slug}`) : "";

  const captureSelection = () => {
    const sel = window.getSelection();
    const root = bodyRef.current;
    if (!sel || sel.isCollapsed || !root || !sel.anchorNode || !root.contains(sel.anchorNode)) {
      setSelection("");
      return;
    }
    setSelection(sel.toString().trim().slice(0, MAX_QUOTE));
  };

  const quoteSelection = () => {
    setQuote(selection);
    setSelection("");
    window.getSelection()?.removeAllRanges();
    document.getElementById("article-comment-body")?.focus();
  };

  const send = async () => {
    setNotice(null);
    const res = await act.run<{ delivered?: boolean }>(`/api/v1/admin/articles/${id}/send`);
    if (res) setNotice(res.delivered ? t("sent") : t("sentQueued"));
  };
  const translate = async () => {
    setNotice(null);
    if (await act.run(`/api/v1/admin/articles/${id}/translate`)) setNotice(t("translateQueued"));
  };
  const setStatus = async (status: "published" | "rejected") => {
    if (await act.run(`/api/v1/admin/articles/${id}/status`, { status })) setConfirmReject(false);
  };
  const save = async () => {
    if (draft && (await act.run(`/api/v1/admin/articles/${id}`, draft, "PATCH"))) setDraft(null);
  };
  const startEdit = () => {
    if (!article) return;
    setViewRev(null);
    setDraft({ title: article.title, description: article.description, content_md: article.content_md });
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeftIcon />
          {t("back")}
        </Button>
      </div>
      <ListState loading={data.loading} error={data.error} empty={!detail} onRetry={data.reload} />

      {article && (
        <>
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <LocaleBadge locale={article.locale} />
              <h2 className="min-w-0 text-lg font-semibold break-words">{article.title}</h2>
              <ArticleStatusBadge status={article.status} />
              <span className="text-xs text-muted-foreground">{t("revisionShort", { n: article.revision })}</span>
              {article.status === "published" && (
                <a href={publicPath} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline">
                  <ExternalLinkIcon className="size-3.5" />
                  {t("viewPublic")}
                </a>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" disabled={act.busy || openCount === 0 || busyJob} onClick={send}>
                <SendIcon />
                {t("sendAgent", { count: openCount })}
              </Button>
              <Button variant="outline" size="sm" disabled={act.busy || article.status === "published" || article.status === "revising"} onClick={() => setStatus("published")}>
                <CheckIcon />
                {t("publish")}
              </Button>
              <Button variant="outline" size="sm" disabled={act.busy || article.status === "rejected" || article.status === "revising"} onClick={() => setConfirmReject(true)}>
                <XIcon />
                {t("reject")}
              </Button>
              {article.locale === "vi" && !hasEn && (
                <Button variant="outline" size="sm" disabled={act.busy || busyJob} onClick={translate}>
                  <LanguagesIcon />
                  {t("translate")}
                </Button>
              )}
              {!draft && (
                <Button variant="outline" size="sm" disabled={act.busy} onClick={startEdit}>
                  <PencilIcon />
                  {t("edit")}
                </Button>
              )}
              {act.busy && <Loader2Icon className="size-4 animate-spin text-muted-foreground" />}
            </div>
            {detail.related.length > 0 && (
              <div className="flex flex-wrap gap-2 text-xs">
                {detail.related.map((r) => (
                  <Button key={r.id} variant="link" size="xs" onClick={() => onOpen(r.id)}>
                    {r.locale.toUpperCase()} · {t(`status.${r.status}`)}
                  </Button>
                ))}
              </div>
            )}
            {act.error && <p className="text-sm text-destructive">{act.error}</p>}
            {notice && !act.error && <p className="text-sm text-success">{notice}</p>}
          </div>

          <div className="grid items-start gap-6 lg:grid-cols-3">
            <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
              {draft ? (
                <div className="flex flex-col gap-3">
                  <TextField id="article-title" label={t("fieldTitle")} value={draft.title} maxLength={120} onChange={(v) => setDraft({ ...draft, title: v })} />
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="article-description">{t("fieldDescription")}</Label>
                    <Textarea id="article-description" value={draft.description} maxLength={300} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
                  </div>
                  <div className="grid gap-4 xl:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="article-content">{t("fieldContent")}</Label>
                      <Textarea
                        id="article-content"
                        value={draft.content_md}
                        maxLength={60000}
                        onChange={(e) => setDraft({ ...draft, content_md: e.target.value })}
                        className="min-h-96 font-mono"
                      />
                    </div>
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <span className="text-sm font-medium">{t("preview")}</span>
                      <div className="rounded-xl border p-3">
                        <MarkdownView md={draft.content_md} />
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" disabled={act.busy} onClick={save}>
                      {act.busy && <Loader2Icon className="animate-spin" />}
                      {t("save")}
                    </Button>
                    <Button variant="outline" size="sm" disabled={act.busy} onClick={() => setDraft(null)}>
                      {t("cancelEdit")}
                    </Button>
                  </div>
                </div>
              ) : (
                shown && (
                  <div className="flex flex-col gap-4">
                    {revision && (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-warning/50 p-2 text-sm text-warning">
                        <span>{t("revisionShort", { n: revision.revision })}</span>
                        <Button variant="ghost" size="xs" onClick={() => setViewRev(null)}>
                          {t("historyClose")}
                        </Button>
                      </div>
                    )}
                    {article?.cover_image_id && (
                      <Image
                        src={`/img/a/${article.cover_image_id}.jpg`}
                        alt={t("cover")}
                        width={1200}
                        height={675}
                        unoptimized
                        className="h-auto max-h-80 w-full rounded-xl border object-cover"
                      />
                    )}
                    {shown.description && (
                      <p className="text-sm text-muted-foreground">
                        <span className="font-medium text-foreground">{t("description")}: </span>
                        {shown.description}
                      </p>
                    )}
                    <div ref={bodyRef} onMouseUp={captureSelection} onKeyUp={captureSelection} onTouchEnd={captureSelection} className="relative rounded-xl border p-4">
                      <MarkdownView md={shown.content_md} />
                      {selection && !revision && (
                        <div className="sticky bottom-3 mt-3 flex justify-center">
                          <Button size="sm" onMouseDown={(e) => e.preventDefault()} onClick={quoteSelection}>
                            {t("commentSelection")}
                          </Button>
                        </div>
                      )}
                    </div>
                    {article.sources.length > 0 && (
                      <div className="flex flex-col gap-1 text-sm">
                        <span className="font-medium">{t("sources")}</span>
                        <ul className="flex list-disc flex-col gap-1 pl-5">
                          {article.sources.map((s) => (
                            <li key={s.url}>
                              <a href={s.url} target="_blank" rel="nofollow noopener noreferrer" className="break-all underline-offset-4 hover:underline">
                                {s.title}
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )
              )}

              <div className="flex flex-col gap-2">
                <h3 className="text-sm font-medium">{t("history")}</h3>
                <ul className="flex flex-col gap-1">
                  {detail.revisions.map((r) => (
                    <li key={r.revision}>
                      <button
                        type="button"
                        title={t("historyView")}
                        onClick={() => setViewRev(r.revision === article.revision ? null : r.revision)}
                        className={cn(
                          "flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg border px-3 py-2 text-left text-sm hover:bg-muted",
                          viewRev === r.revision && "border-border-strong bg-muted",
                        )}
                      >
                        <span className="font-medium tabular-nums">{t("revisionShort", { n: r.revision })}</span>
                        <span className="text-muted-foreground">{t(`historyAuthor.${r.author}`)}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">{formatDateTime(r.created_at, locale)}</span>
                        {r.note && <span className="w-full truncate text-xs text-muted-foreground">{r.note}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <CommentsColumn
              articleId={id}
              comments={comments}
              jobs={jobs}
              quote={quote}
              onClearQuote={() => setQuote("")}
              reload={data.reload}
            />
          </div>

          <AlertDialog open={confirmReject} onOpenChange={setConfirmReject}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("rejectTitle")}</AlertDialogTitle>
                <AlertDialogDescription>{t("rejectDescription")}</AlertDialogDescription>
              </AlertDialogHeader>
              {act.error && <p className="text-sm text-destructive">{act.error}</p>}
              <AlertDialogFooter>
                <AlertDialogCancel>{tAdmin("cancel")}</AlertDialogCancel>
                <Button variant="destructive" disabled={act.busy} onClick={() => setStatus("rejected")}>
                  {act.busy && <Loader2Icon className="animate-spin" />}
                  {t("reject")}
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </div>
  );
}
