"use client";

import { CheckIcon, FolderPlusIcon, Loader2Icon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { slugify, type CallCatalog, type CallGroup, type CallType } from "@/lib/categories";
import { api } from "@/lib/client/api";
import { FilterSelect, ListState, StatusBadge, useAction, useAdminError } from "./shared";

type GroupDraft = { id?: number; name_vi: string; name_en: string; sort_order: string };
type TypeDraft = {
  key?: string;
  slug: string;
  group_id: string;
  name_vi: string;
  name_en: string;
  weight: string;
  needs_detail: boolean;
  active: boolean;
  sort_order: string;
};

function useCatalog() {
  const errorMessage = useAdminError();
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<{ nonce: number; data: CallCatalog | null; error: string | null }>({
    nonce: -1,
    data: null,
    error: null,
  });
  useEffect(() => {
    let alive = true;
    api<CallCatalog>("/api/v1/admin/call-types")
      .then((data) => alive && setState({ nonce, data, error: null }))
      .catch((err) => alive && setState((s) => ({ nonce, data: s.data, error: errorMessage(err) })));
    return () => {
      alive = false;
    };
  }, [nonce, errorMessage]);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { data: state.data, error: state.error, loading: state.nonce !== nonce, reload };
}

function nextOrder(items: { sort_order: number }[]): string {
  return String(items.reduce((m, x) => Math.max(m, x.sort_order), 0) + 10);
}

export function CallTypesPanel() {
  const t = useTranslations("Admin.callTypes");
  const catalog = useCatalog();
  const action = useAction(catalog.reload);
  const [group, setGroup] = useState<GroupDraft | null>(null);
  const [type, setType] = useState<TypeDraft | null>(null);
  const groups = catalog.data?.groups ?? [];
  const types = catalog.data?.types ?? [];
  const rows = groups.map((g) => ({ group: g, types: types.filter((x) => x.group_id === g.id) }));

  const newGroup = () => setGroup({ name_vi: "", name_en: "", sort_order: nextOrder(groups) });
  const editGroup = (g: CallGroup) => setGroup({ id: g.id, name_vi: g.name_vi, name_en: g.name_en, sort_order: String(g.sort_order) });
  const newType = (groupId?: number) => {
    const gid = groupId ?? groups[0]?.id;
    setType({
      slug: "",
      group_id: gid ? String(gid) : "",
      name_vi: "",
      name_en: "",
      weight: "0.5",
      needs_detail: false,
      active: true,
      sort_order: nextOrder(types.filter((x) => x.group_id === gid)),
    });
  };
  const editType = (c: CallType) =>
    setType({
      key: c.key,
      slug: c.slug,
      group_id: String(c.group_id),
      name_vi: c.name_vi,
      name_en: c.name_en,
      weight: String(c.weight),
      needs_detail: c.needs_detail,
      active: c.active,
      sort_order: String(c.sort_order),
    });

  const saveGroup = async (d: GroupDraft) => {
    const body = { name_vi: d.name_vi, name_en: d.name_en, sort_order: Number(d.sort_order || 0) };
    const done = d.id
      ? await action.run(`/api/v1/admin/call-groups/${d.id}`, body)
      : await action.run("/api/v1/admin/call-groups", body, "POST");
    if (done) setGroup(null);
  };
  const removeGroup = (g: CallGroup) => action.run(`/api/v1/admin/call-groups/${g.id}`, undefined, "DELETE");
  const saveType = async (d: TypeDraft) => {
    const body = {
      group_id: Number(d.group_id),
      name_vi: d.name_vi,
      name_en: d.name_en,
      weight: d.weight === "" ? "" : Number(d.weight),
      needs_detail: d.needs_detail,
      active: d.active,
      sort_order: Number(d.sort_order || 0),
    };
    const done = d.key
      ? await action.run(`/api/v1/admin/call-types/${encodeURIComponent(d.key)}`, body)
      : await action.run("/api/v1/admin/call-types", { ...body, slug: d.slug }, "POST");
    if (done) setType(null);
  };

  const typeActions = (c: CallType) => (
    <Button variant="ghost" size="icon-sm" aria-label={t("editType")} title={t("editType")} onClick={() => editType(c)}>
      <PencilIcon />
    </Button>
  );
  const groupActions = (g: CallGroup, empty: boolean) => (
    <div className="flex justify-end gap-1">
      <Button variant="ghost" size="icon-sm" aria-label={t("addType")} title={t("addType")} onClick={() => newType(g.id)}>
        <PlusIcon />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label={t("editGroup")} title={t("editGroup")} onClick={() => editGroup(g)}>
        <PencilIcon />
      </Button>
      {empty && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("deleteGroup")}
          title={t("deleteGroup")}
          disabled={action.busy}
          onClick={() => removeGroup(g)}
        >
          <Trash2Icon />
        </Button>
      )}
    </div>
  );
  const status = (c: CallType) => <StatusBadge status={c.active ? "active" : "hidden"} label={c.active ? t("active") : t("inactive")} />;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" className="h-9" onClick={newGroup}>
          <FolderPlusIcon />
          {t("addGroup")}
        </Button>
        <Button size="sm" className="h-9" disabled={!groups.length} onClick={() => newType()}>
          <PlusIcon />
          {t("addType")}
        </Button>
        {catalog.loading && catalog.data && <Loader2Icon className="size-4 animate-spin text-muted-foreground" />}
      </div>
      <p className="text-sm text-muted-foreground">{t("hint")}</p>
      {action.error && !group && !type && <p className="text-sm text-destructive">{action.error}</p>}
      <ListState loading={catalog.loading} error={catalog.error} empty={!groups.length} onRetry={catalog.reload} />

      {groups.length > 0 && (
        <>
          <div className="hidden rounded-xl border md:block">
            <Table className="table-fixed">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("colName")}</TableHead>
                  <TableHead className="w-44">{t("colSlug")}</TableHead>
                  <TableHead className="w-28 text-right">{t("colWeight")}</TableHead>
                  <TableHead className="w-28 text-center">{t("colDetail")}</TableHead>
                  <TableHead className="w-32">{t("colStatus")}</TableHead>
                  <TableHead className="w-20 text-right">{t("colOrder")}</TableHead>
                  <TableHead className="w-32 text-right">{t("colActions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(({ group: g, types: list }) => [
                  <TableRow key={`g${g.id}`} className="bg-muted/50 hover:bg-muted/50">
                    <TableCell colSpan={5} className="font-medium">
                      {g.name_vi} <span className="font-normal text-muted-foreground">· {g.name_en}</span>
                      {!list.length && <span className="ml-2 text-xs font-normal text-muted-foreground">{t("emptyGroup")}</span>}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground tabular-nums">{g.sort_order}</TableCell>
                    <TableCell>{groupActions(g, !list.length)}</TableCell>
                  </TableRow>,
                  ...list.map((c) => (
                    <TableRow key={c.key}>
                      <TableCell className="pl-6">
                        <span className="block truncate">{c.name_vi}</span>
                        <span className="block truncate text-xs text-muted-foreground">{c.name_en}</span>
                      </TableCell>
                      <TableCell className="truncate font-mono text-xs text-muted-foreground" title={`key: ${c.key}`}>
                        {c.slug}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{c.weight}</TableCell>
                      <TableCell className="text-center">
                        {c.needs_detail && <CheckIcon aria-label={t("colDetail")} className="mx-auto size-4" />}
                      </TableCell>
                      <TableCell>{status(c)}</TableCell>
                      <TableCell className="text-right tabular-nums">{c.sort_order}</TableCell>
                      <TableCell className="text-right">{typeActions(c)}</TableCell>
                    </TableRow>
                  )),
                ])}
              </TableBody>
            </Table>
          </div>

          <ul className="flex flex-col gap-3 md:hidden">
            {rows.map(({ group: g, types: list }) => (
              <li key={g.id} className="flex flex-col rounded-xl border text-sm">
                <div className="flex items-center justify-between gap-2 border-b bg-muted/50 px-3 py-2">
                  <span className="min-w-0 truncate font-medium">
                    {g.name_vi} <span className="font-normal text-muted-foreground">· {g.name_en}</span>
                  </span>
                  {groupActions(g, !list.length)}
                </div>
                {list.length ? (
                  <ul className="divide-y">
                    {list.map((c) => (
                      <li key={c.key} className="flex items-center justify-between gap-2 px-3 py-2">
                        <div className="flex min-w-0 flex-col gap-1">
                          <span className="truncate">{c.name_vi}</span>
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                            <span className="font-mono">{c.slug}</span>
                            <span className="tabular-nums">
                              {t("colWeight")}: {c.weight}
                            </span>
                            {c.needs_detail && <span>{t("colDetail")}</span>}
                            {status(c)}
                          </span>
                        </div>
                        {typeActions(c)}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="px-3 py-2 text-xs text-muted-foreground">{t("emptyGroup")}</p>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <GroupDialog draft={group} busy={action.busy} error={action.error} onClose={() => setGroup(null)} onSave={saveGroup} />
      <TypeDialog draft={type} groups={groups} busy={action.busy} error={action.error} onClose={() => setType(null)} onSave={saveType} />
    </div>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  ...props
}: { id: string; label: string; value: string; onChange: (v: string) => void } & Omit<React.ComponentProps<typeof Input>, "onChange" | "value">) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} className="h-9" {...props} />
    </div>
  );
}

function GroupDialog({
  draft,
  busy,
  error,
  onClose,
  onSave,
}: {
  draft: GroupDraft | null;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (d: GroupDraft) => void;
}) {
  const t = useTranslations("Admin.callTypes");
  const ta = useTranslations("Admin");
  const [form, setForm] = useState<GroupDraft | null>(draft);
  const [prev, setPrev] = useState(draft);
  if (draft !== prev) {
    setPrev(draft);
    setForm(draft);
  }
  const set = (patch: Partial<GroupDraft>) => setForm((f) => (f ? { ...f, ...patch } : f));
  return (
    <Dialog open={draft !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        {form && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              onSave(form);
            }}
          >
            <DialogHeader>
              <DialogTitle>{form.id ? t("editGroup") : t("addGroup")}</DialogTitle>
            </DialogHeader>
            <TextField id="group-vi" label={t("nameVi")} required minLength={2} maxLength={40} value={form.name_vi} onChange={(v) => set({ name_vi: v })} />
            <TextField id="group-en" label={t("nameEn")} required minLength={2} maxLength={40} value={form.name_en} onChange={(v) => set({ name_en: v })} />
            <TextField id="group-order" label={t("sortOrder")} type="number" step={1} value={form.sort_order} onChange={(v) => set({ sort_order: v })} />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                {ta("cancel")}
              </Button>
              <Button type="submit" disabled={busy}>
                {t("save")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function TypeDialog({
  draft,
  groups,
  busy,
  error,
  onClose,
  onSave,
}: {
  draft: TypeDraft | null;
  groups: CallGroup[];
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (d: TypeDraft) => void;
}) {
  const t = useTranslations("Admin.callTypes");
  const ta = useTranslations("Admin");
  const [form, setForm] = useState<TypeDraft | null>(draft);
  const [slugTouched, setSlugTouched] = useState(false);
  const [prev, setPrev] = useState(draft);
  if (draft !== prev) {
    setPrev(draft);
    setForm(draft);
    setSlugTouched(false);
  }
  const set = (patch: Partial<TypeDraft>) => setForm((f) => (f ? { ...f, ...patch } : f));
  const creating = !form?.key;
  return (
    <Dialog open={draft !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {form && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              onSave(form);
            }}
          >
            <DialogHeader>
              <DialogTitle>{creating ? t("addType") : t("editType")}</DialogTitle>
            </DialogHeader>
            <div className="flex flex-col gap-1.5">
              <Label>{t("group")}</Label>
              <FilterSelect
                label={t("group")}
                value={form.group_id}
                options={groups.map((g) => ({ value: String(g.id), label: g.name_vi }))}
                onChange={(v) => set({ group_id: v })}
              />
            </div>
            <TextField
              id="type-vi"
              label={t("nameVi")}
              required
              minLength={2}
              maxLength={40}
              value={form.name_vi}
              onChange={(v) => set(creating && !slugTouched ? { name_vi: v, slug: slugify(v) } : { name_vi: v })}
            />
            <TextField id="type-en" label={t("nameEn")} required minLength={2} maxLength={40} value={form.name_en} onChange={(v) => set({ name_en: v })} />
            <div className="flex flex-col gap-1.5">
              <TextField
                id="type-slug"
                label={t("slug")}
                required
                maxLength={40}
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                disabled={!creating}
                value={form.slug}
                onChange={(v) => {
                  setSlugTouched(true);
                  set({ slug: v });
                }}
                className="h-9 font-mono"
              />
              <p className="text-xs text-muted-foreground">{creating ? t("slugHint") : t("slugLocked", { key: form.key ?? "" })}</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <TextField
                id="type-weight"
                label={t("weight")}
                type="number"
                required
                min={0}
                max={1}
                step={0.05}
                value={form.weight}
                onChange={(v) => set({ weight: v })}
              />
              <TextField id="type-order" label={t("sortOrder")} type="number" step={1} value={form.sort_order} onChange={(v) => set({ sort_order: v })} />
            </div>
            <p className="-mt-2 text-xs text-muted-foreground">{t("weightHint")}</p>
            <Label className="font-normal">
              <Checkbox checked={form.needs_detail} onCheckedChange={(v) => set({ needs_detail: v === true })} />
              {t("needsDetail")}
            </Label>
            <Label className="font-normal">
              <Checkbox checked={form.active} onCheckedChange={(v) => set({ active: v === true })} />
              {t("activeLabel")}
            </Label>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                {ta("cancel")}
              </Button>
              <Button type="submit" disabled={busy}>
                {t("save")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
