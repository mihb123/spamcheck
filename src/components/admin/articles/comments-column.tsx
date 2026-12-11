"use client";

import { Loader2Icon, Trash2Icon, XIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAction } from "../shared";
import type { ArticleComment, ArticleJob } from "./types";

const TONE: Record<ArticleComment["status"], string> = {
  open: "border-warning/50 text-warning",
  sent: "text-muted-foreground",
  resolved: "border-success/40 text-success",
};

export function CommentsColumn({
  articleId,
  comments,
  jobs,
  quote,
  onClearQuote,
  reload,
}: {
  articleId: number;
  comments: ArticleComment[];
  jobs: ArticleJob[];
  quote: string;
  onClearQuote: () => void;
  reload: () => void;
}) {
  const t = useTranslations("Admin.articles");
  const locale = useLocale();
  const action = useAction(reload);
  const [body, setBody] = useState("");
  const job = jobs.reduce<ArticleJob | null>((latest, j) => (!latest || j.id > latest.id ? j : latest), null);
  const jobText = job && (job.status === "pending" || job.status === "running" || job.status === "failed") ? t(`job.${job.status}`) : null;

  const add = async () => {
    const payload = quote ? { quote, body: body.trim() } : { body: body.trim() };
    if (await action.run(`/api/v1/admin/articles/${articleId}/comments`, payload, "POST")) {
      setBody("");
      onClearQuote();
    }
  };

  return (
    <aside className="flex flex-col gap-3 lg:sticky lg:top-4">
      <h3 className="text-sm font-medium">{t("commentsTitle")}</h3>
      {job && jobText && (
        <div
          className={cn(
            "rounded-xl border p-2 text-sm",
            job.status === "failed" ? "border-destructive/40 text-destructive" : "border-warning/50 text-warning",
          )}
        >
          <p className="flex items-center gap-2">
            {job.status !== "failed" && <Loader2Icon className="size-4 animate-spin" />}
            {jobText} ({t(`job.kind.${job.kind as "revise" | "translate" | "write"}`)})
          </p>
          {job.status === "failed" && job.error && <p className="mt-1 text-xs break-words">{job.error}</p>}
        </div>
      )}

      <div className="flex flex-col gap-2 rounded-xl border p-3">
        {quote && (
          <div className="flex items-start gap-2">
            <blockquote className="line-clamp-4 min-w-0 flex-1 border-l-2 border-border-strong pl-2 text-xs text-muted-foreground">{quote}</blockquote>
            <Button variant="ghost" size="icon-xs" aria-label={t("clearQuote")} title={t("clearQuote")} onClick={onClearQuote}>
              <XIcon />
            </Button>
          </div>
        )}
        <Textarea
          id="article-comment-body"
          value={body}
          maxLength={2000}
          placeholder={t("commentPlaceholder")}
          onChange={(e) => setBody(e.target.value)}
        />
        {action.error && <p className="text-sm text-destructive">{action.error}</p>}
        <div>
          <Button size="sm" disabled={action.busy || !body.trim()} onClick={add}>
            {action.busy && <Loader2Icon className="animate-spin" />}
            {t("commentAdd")}
          </Button>
        </div>
      </div>

      {comments.length === 0 && <p className="text-sm text-muted-foreground">{t("commentNone")}</p>}
      <ul className="flex flex-col gap-2">
        {comments.map((c) => (
          <li key={c.id} className="flex flex-col gap-1.5 rounded-xl border p-3 text-sm">
            {c.quote && <blockquote className="line-clamp-4 border-l-2 border-border-strong pl-2 text-xs text-muted-foreground">{c.quote}</blockquote>}
            <p className="whitespace-pre-wrap break-words">{c.body}</p>
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="flex items-center gap-2">
                <Badge variant="outline" className={TONE[c.status]}>
                  {t(`commentStatus.${c.status}`)}
                </Badge>
                <span>{t("revisionShort", { n: c.revision })}</span>
                <span className="tabular-nums">{formatDateTime(c.created_at, locale)}</span>
              </span>
              {c.status === "open" && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("commentDelete")}
                  title={t("commentDelete")}
                  disabled={action.busy}
                  onClick={() => action.run(`/api/v1/admin/articles/${articleId}/comments/${c.id}`, undefined, "DELETE")}
                >
                  <Trash2Icon />
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </aside>
  );
}
