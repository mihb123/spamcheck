"use client";

import { Loader2Icon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { localName, slugify } from "@/lib/categories";
import { api } from "@/lib/client/api";
import { FilterSelect, ListState, TextField, useAction, useAdminData, useAdminError } from "../shared";
import type { ArticleCategory } from "./types";

const PATH = "/api/v1/admin/article-categories";
type CategoryDraft = { id?: number; name_vi: string; name_en: string };

export function useArticleCategories() {
  const data = useAdminData<{ items: ArticleCategory[] }>(PATH, {});
  return { ...data, items: data.data?.items ?? [] };
}

export function CategoryPicker({ value, onChange }: { value: number | null; onChange: (id: number) => void }) {
  const t = useTranslations("Admin.articles.categories");
  const locale = useLocale();
  const categories = useArticleCategories();
  const [draft, setDraft] = useState<CategoryDraft | null>(null);
  const options = categories.items.map((c) => ({ value: String(c.id), label: localName(c, locale) }));

  return (
    <div className="flex flex-col gap-1.5">
      <Label>{t("field")}</Label>
      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect
          label={t("field")}
          value={value ? String(value) : "none"}
          options={value ? options : [{ value: "none", label: t("none") }, ...options]}
          onChange={(v) => v !== "none" && onChange(Number(v))}
        />
        <Button variant="outline" size="sm" className="h-9" onClick={() => setDraft({ name_vi: "", name_en: "" })}>
          <PlusIcon />
          {t("add")}
        </Button>
      </div>
      {categories.error && <p className="text-sm text-destructive">{categories.error}</p>}
      <CategoryDialog
        draft={draft}
        onClose={() => setDraft(null)}
        onSaved={(c) => {
          categories.reload();
          onChange(c.id);
        }}
      />
    </div>
  );
}

export function CategoriesPanel({ onOpen }: { onOpen: (id: number) => void }) {
  const t = useTranslations("Admin.articles.categories");
  const categories = useArticleCategories();
  const action = useAction(categories.reload);
  const [draft, setDraft] = useState<CategoryDraft | null>(null);

  const count = (c: ArticleCategory) => (
    <Button variant="link" size="xs" className="px-0 tabular-nums" disabled={!c.article_count} onClick={() => onOpen(c.id)}>
      {t("count", { count: c.article_count })}
    </Button>
  );
  const actions = (c: ArticleCategory) => (
    <div className="flex justify-end gap-1">
      <Button variant="ghost" size="icon-sm" aria-label={t("edit")} title={t("edit")} onClick={() => setDraft({ id: c.id, name_vi: c.name_vi, name_en: c.name_en })}>
        <PencilIcon />
      </Button>
      {!c.article_count && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("delete")}
          title={t("delete")}
          disabled={action.busy}
          onClick={() => action.run(`${PATH}/${c.id}`, undefined, "DELETE")}
        >
          <Trash2Icon />
        </Button>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Button size="sm" className="h-9" onClick={() => setDraft({ name_vi: "", name_en: "" })}>
          <PlusIcon />
          {t("add")}
        </Button>
        {categories.loading && categories.data && <Loader2Icon className="size-4 animate-spin text-muted-foreground" />}
      </div>
      <p className="text-sm text-muted-foreground">{t("hint")}</p>
      {action.error && <p className="text-sm text-destructive">{action.error}</p>}
      <ListState loading={categories.loading} error={categories.error} empty={!categories.items.length} onRetry={categories.reload} />
      {categories.items.length > 0 && (
        <>
          <div className="hidden rounded-xl border md:block">
            <Table className="table-fixed">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("nameVi")}</TableHead>
                  <TableHead>{t("nameEn")}</TableHead>
                  <TableHead>{t("slug")}</TableHead>
                  <TableHead className="w-28">{t("articles")}</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {categories.items.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="truncate font-medium">{c.name_vi}</TableCell>
                    <TableCell className="truncate text-muted-foreground">{c.name_en}</TableCell>
                    <TableCell className="truncate font-mono text-xs text-muted-foreground" title={c.slug}>
                      {c.slug}
                    </TableCell>
                    <TableCell>{count(c)}</TableCell>
                    <TableCell>{actions(c)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ul className="flex flex-col gap-2 md:hidden">
            {categories.items.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 rounded-xl border p-3 text-sm">
                <div className="flex min-w-0 flex-col items-start gap-0.5">
                  <span className="font-medium">{c.name_vi}</span>
                  <span className="text-muted-foreground">{c.name_en}</span>
                  <span className="font-mono text-xs break-all text-muted-foreground">{c.slug}</span>
                  {count(c)}
                </div>
                {actions(c)}
              </li>
            ))}
          </ul>
        </>
      )}
      <CategoryDialog draft={draft} onClose={() => setDraft(null)} onSaved={categories.reload} />
    </div>
  );
}

function CategoryDialog({ draft, onClose, onSaved }: { draft: CategoryDraft | null; onClose: () => void; onSaved: (c: ArticleCategory) => void }) {
  const t = useTranslations("Admin.articles.categories");
  const ta = useTranslations("Admin");
  const errorMessage = useAdminError();
  const [form, setForm] = useState<CategoryDraft | null>(draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prev, setPrev] = useState(draft);
  if (draft !== prev) {
    setPrev(draft);
    setForm(draft);
    setError(null);
  }

  const save = async (d: CategoryDraft) => {
    setBusy(true);
    setError(null);
    try {
      const body = { name_vi: d.name_vi, name_en: d.name_en };
      const saved = await api<ArticleCategory>(d.id ? `${PATH}/${d.id}` : PATH, { method: d.id ? "PATCH" : "POST", body });
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={draft !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        {form && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              save(form);
            }}
          >
            <DialogHeader>
              <DialogTitle>{form.id ? t("edit") : t("add")}</DialogTitle>
            </DialogHeader>
            <TextField id="category-vi" label={t("nameVi")} required minLength={2} maxLength={40} value={form.name_vi} onChange={(v) => setForm({ ...form, name_vi: v })} />
            <TextField id="category-en" label={t("nameEn")} required minLength={2} maxLength={40} value={form.name_en} onChange={(v) => setForm({ ...form, name_en: v })} />
            <p className="text-xs text-muted-foreground">
              {t("slug")}: <span className="font-mono break-all">{slugify(form.name_vi, 60) || "…"}</span>
            </p>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                {ta("cancel")}
              </Button>
              <Button type="submit" disabled={busy}>
                {busy && <Loader2Icon className="animate-spin" />}
                {t("save")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
