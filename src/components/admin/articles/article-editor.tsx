"use client";

import { Loader2Icon } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { TextField } from "../shared";
import { MarkdownView } from "./markdown-view";

export type Draft = { title: string; description: string; content_md: string };

function Counter({ n, min, max }: { n: number; min: number; max: number }) {
  return <span className={cn("text-xs tabular-nums", n < min || n > max ? "text-warning" : "text-muted-foreground")}>{`${n} / ${min}–${max}`}</span>;
}

export function ArticleEditor({
  draft,
  original,
  coverId,
  published,
  busy,
  onChange,
  onSave,
  onCancel,
}: {
  draft: Draft;
  original: Draft;
  coverId: number | null;
  published: boolean;
  busy: boolean;
  onChange: (d: Draft) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("Admin.articles");
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const dirty = draft.title !== original.title || draft.description !== original.description || draft.content_md !== original.content_md;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      if (dirty && !busy) onSave();
    }
  };

  return (
    <div className="flex flex-col gap-3" onKeyDown={onKeyDown}>
      {published && <p className="rounded-xl border border-warning/50 p-2 text-sm text-warning">{t("editPublishedHint")}</p>}
      <Tabs value={mode} onValueChange={(v) => setMode(v === "preview" ? "preview" : "edit")} className="xl:hidden">
        <TabsList variant="line">
          <TabsTrigger value="edit">{t("editTab")}</TabsTrigger>
          <TabsTrigger value="preview">{t("preview")}</TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div className={cn("flex min-w-0 flex-col gap-3", mode === "preview" && "hidden xl:flex")}>
          <div className="flex flex-col gap-1">
            <TextField id="article-title" label={t("fieldTitle")} value={draft.title} maxLength={120} onChange={(v) => onChange({ ...draft, title: v })} />
            <Counter n={[...draft.title].length} min={45} max={65} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="article-description">{t("fieldDescription")}</Label>
            <Textarea id="article-description" value={draft.description} maxLength={300} onChange={(e) => onChange({ ...draft, description: e.target.value })} />
            <Counter n={[...draft.description].length} min={120} max={160} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="article-content">{t("fieldContent")}</Label>
            <Textarea
              id="article-content"
              value={draft.content_md}
              maxLength={60000}
              onChange={(e) => onChange({ ...draft, content_md: e.target.value })}
              className="min-h-[60dvh] font-mono text-sm"
            />
          </div>
        </div>
        <div
          className={cn(
            "flex min-w-0 flex-col gap-3 rounded-xl border p-4 xl:sticky xl:top-4 xl:max-h-[calc(100dvh-2rem)] xl:overflow-y-auto",
            mode === "edit" && "hidden xl:flex",
          )}
        >
          <span className="text-xs font-medium text-muted-foreground uppercase">{t("preview")}</span>
          <h1 className="text-2xl font-semibold tracking-tight text-balance">{draft.title}</h1>
          {draft.description && <p className="text-muted-foreground">{draft.description}</p>}
          {coverId && <Image src={`/img/a/${coverId}.jpg`} alt={t("cover")} width={1200} height={675} unoptimized className="h-auto w-full rounded-xl border" />}
          <MarkdownView md={draft.content_md} />
        </div>
      </div>
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 border-t bg-background py-3">
        <Button size="sm" disabled={busy || !dirty} onClick={onSave}>
          {busy && <Loader2Icon className="animate-spin" />}
          {published ? t("savePublished") : t("save")}
        </Button>
        <Button variant="outline" size="sm" disabled={busy} onClick={onCancel}>
          {t("cancelEdit")}
        </Button>
        <span className="text-xs text-muted-foreground">{dirty ? t("unsaved") : t("noChanges")}</span>
      </div>
    </div>
  );
}
