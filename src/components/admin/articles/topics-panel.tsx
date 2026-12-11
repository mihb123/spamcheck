"use client";

import { CheckIcon, Loader2Icon, PlusIcon, Trash2Icon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ListState, TextField, useAction, useAdminData } from "../shared";
import type { WriterSession, WriterTopic } from "./types";

type Data = { topics: WriterTopic[]; sessions: WriterSession[] };

export function TopicsPanel({ onOpen }: { onOpen: (id: number) => void }) {
  const t = useTranslations("Admin.articles.topics");
  const locale = useLocale();
  const data = useAdminData<Data>("/api/v1/admin/writer-topics", {});
  const action = useAction(data.reload);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const topics = data.data?.topics ?? [];
  const sessions = (data.data?.sessions ?? []).slice(0, 7);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await action.run("/api/v1/admin/writer-topics", { title: title.trim(), note: note.trim() }, "POST")) {
      setTitle("");
      setNote("");
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-3">
        <form onSubmit={add} className="flex flex-col gap-3 rounded-xl border p-3">
          <h3 className="text-sm font-medium">{t("addTitle")}</h3>
          <TextField id="topic-title" label={t("fieldTitle")} value={title} onChange={setTitle} maxLength={200} />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="topic-note">{t("fieldNote")}</Label>
            <Textarea id="topic-note" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
          </div>
          {action.error && <p className="text-sm text-destructive">{action.error}</p>}
          <div>
            <Button type="submit" size="sm" disabled={action.busy || title.trim().length < 5}>
              {action.busy ? <Loader2Icon className="animate-spin" /> : <PlusIcon />}
              {t("add")}
            </Button>
          </div>
        </form>

        <h3 className="text-sm font-medium">{t("list")}</h3>
        <ListState loading={data.loading} error={data.error} empty={!topics.length} onRetry={data.reload} />
        {topics.length > 0 && (
          <ul className="flex flex-col gap-2">
            {topics.map((x) => (
              <li key={x.id} className="flex items-start justify-between gap-2 rounded-xl border p-3 text-sm">
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="font-medium">{x.title}</span>
                  {x.note && <span className="whitespace-pre-wrap text-xs text-muted-foreground">{x.note}</span>}
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Badge variant="outline" className={cn(x.status === "queued" ? "border-warning/50 text-warning" : "text-muted-foreground")}>
                      {t(`status.${x.status}`)}
                    </Badge>
                    <span className="tabular-nums">{formatDateTime(x.created_at, locale)}</span>
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("delete")}
                  title={t("delete")}
                  disabled={action.busy}
                  onClick={() => action.run(`/api/v1/admin/writer-topics/${x.id}`, undefined, "DELETE")}
                >
                  <Trash2Icon />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">{t("sessions")}</h3>
        {!data.loading && !sessions.length && !data.error && <p className="rounded-xl border p-4 text-sm text-muted-foreground">{t("noSessions")}</p>}
        <ul className="flex flex-col gap-2">
          {sessions.map((s) => (
            <li key={s.day} className="flex flex-col gap-2 rounded-xl border p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium tabular-nums">{s.day}</span>
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="outline">{s.status}</Badge>
                  {s.article_id && (
                    <Button variant="link" size="xs" onClick={() => onOpen(s.article_id as number)}>
                      {t("openArticle")}
                    </Button>
                  )}
                </span>
              </div>
              <ol className="flex flex-col gap-1">
                {s.topics.map((x, i) => {
                  const chosen = s.chosen === i + 1;
                  return (
                    <li key={`${i}-${x.title}`} className={cn("flex items-start gap-2", chosen ? "font-medium text-success" : "text-muted-foreground")}>
                      {chosen ? <CheckIcon className="mt-0.5 size-4 shrink-0" aria-label={t("chosen")} /> : <span className="size-4 shrink-0" />}
                      <span>{x.title}</span>
                    </li>
                  );
                })}
              </ol>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
