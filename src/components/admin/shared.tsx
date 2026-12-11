"use client";

import { ChevronLeftIcon, ChevronRightIcon, Loader2Icon, SearchIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, ApiClientError } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import type { Params } from "./params";

export type Page<T> = { items: T[]; total: number; page: number; per_page: number };

export type { Params } from "./params";

export type PanelProps = { params: Params; update: (patch: Params, keepPage?: boolean) => void };

export const PER_PAGE = ["25", "50", "100"];

export function useAdminError() {
  const t = useTranslations("Admin.errors");
  return useCallback(
    (err: unknown) => {
      const code = err instanceof ApiClientError ? err.code : "network";
      return t.has(code) ? t(code) : t("generic");
    },
    [t],
  );
}

export function useAdminData<T>(path: string, query: Record<string, string | undefined>) {
  const errorMessage = useAdminError();
  const qs = new URLSearchParams(Object.entries(query).filter((e): e is [string, string] => !!e[1])).toString();
  const key = qs ? `${path}?${qs}` : path;
  const [nonce, setNonce] = useState(0);
  const req = `${key}#${nonce}`;
  const [state, setState] = useState<{ req: string; data: T | null; error: string | null }>({
    req: "",
    data: null,
    error: null,
  });
  useEffect(() => {
    let alive = true;
    api<T>(key)
      .then((data) => alive && setState({ req, data, error: null }))
      .catch((err) => alive && setState((s) => ({ req, data: s.data, error: errorMessage(err) })));
    return () => {
      alive = false;
    };
  }, [key, req, errorMessage]);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { data: state.data, error: state.error, loading: state.req !== req, reload };
}

export function useAdminList<T, X = object>(path: string, query: Record<string, string | undefined>) {
  return useAdminData<Page<T> & X>(path, query);
}

export function useAction(reload: () => void) {
  const errorMessage = useAdminError();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(
    async (path: string, body?: unknown, method = "PATCH") => {
      setBusy(true);
      setError(null);
      try {
        await api(path, { method, body });
        reload();
        return true;
      } catch (err) {
        setError(errorMessage(err));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [reload, errorMessage],
  );
  return { busy, error, run };
}

export function SearchBox({ value, placeholder, onSearch }: { value: string; placeholder: string; onSearch: (q: string) => void }) {
  const t = useTranslations("Admin");
  const [text, setText] = useState(value);
  useEffect(() => {
    if (text.trim() === value) return;
    const id = setTimeout(() => onSearch(text.trim()), 500);
    return () => clearTimeout(id);
  }, [text, value, onSearch]);
  return (
    <InputGroup className="h-9 w-full sm:max-w-xs">
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        aria-label={t("search")}
        placeholder={placeholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="text-base md:text-sm"
      />
    </InputGroup>
  );
}

export function FilterSelect<V extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: V;
  options: { value: V; label: string }[];
  onChange: (v: V) => void;
}) {
  return (
    <Select items={options} value={value} onValueChange={(v) => v && onChange(v as V)}>
      <SelectTrigger aria-label={label} className="h-9 min-w-40">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function FilterChip({ label, onClear }: { label: string; onClear: () => void }) {
  const t = useTranslations("Admin");
  return (
    <Badge variant="outline" className="h-7 max-w-full gap-1 pr-1 font-mono">
      <span className="truncate">{label}</span>
      <button type="button" aria-label={t("clear")} onClick={onClear} className="rounded-full p-0.5 hover:bg-muted">
        <XIcon className="size-3" />
      </button>
    </Badge>
  );
}

export function ListState({ loading, error, empty, onRetry }: { loading: boolean; error: string | null; empty: boolean; onRetry: () => void }) {
  const t = useTranslations("Admin");
  if (error) {
    return (
      <div className="flex items-center gap-3 rounded-xl border p-4 text-sm text-destructive">
        {error}
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t("retry")}
        </Button>
      </div>
    );
  }
  if (loading && empty) {
    return (
      <p className="flex items-center gap-2 rounded-xl border p-4 text-sm text-muted-foreground">
        <Loader2Icon className="size-4 animate-spin" />
        {t("loading")}
      </p>
    );
  }
  if (empty) return <p className="rounded-xl border p-4 text-sm text-muted-foreground">{t("empty")}</p>;
  return null;
}

export function AdminPagination({
  total,
  page,
  perPage,
  update,
}: {
  total: number;
  page: number;
  perPage: number;
  update: PanelProps["update"];
}) {
  const t = useTranslations("Admin");
  const pages = Math.max(1, Math.ceil(total / perPage));
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
      <span className="tabular-nums">{t("total", { count: total })}</span>
      <div className="flex items-center gap-2">
        {total > Number(PER_PAGE[0]) && (
          <FilterSelect
            label={t("perPage", { count: perPage })}
            value={String(perPage)}
            options={PER_PAGE.map((n) => ({ value: n, label: t("perPage", { count: n }) }))}
            onChange={(v) => update({ per_page: v === PER_PAGE[0] ? undefined : v })}
          />
        )}
        {pages > 1 && (
          <>
            <Button
              variant="outline"
              size="icon"
              aria-label={t("prev")}
              disabled={page <= 1}
              onClick={() => update({ page: page - 1 > 1 ? String(page - 1) : undefined }, true)}
            >
              <ChevronLeftIcon />
            </Button>
            <span className="tabular-nums">{t("page", { page, pages })}</span>
            <Button
              variant="outline"
              size="icon"
              aria-label={t("next")}
              disabled={page >= pages}
              onClick={() => update({ page: String(page + 1) }, true)}
            >
              <ChevronRightIcon />
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

const TONE: Record<string, string> = {
  visible: "border-success/40 text-success",
  active: "border-success/40 text-success",
  approved: "border-success/40 text-success",
  hidden_pending: "border-warning/50 text-warning",
  pending: "border-warning/50 text-warning",
  pending_email: "text-muted-foreground",
  hidden: "text-muted-foreground",
  rejected: "text-muted-foreground",
  none: "text-muted-foreground",
  deleted: "border-destructive/40 text-destructive",
  locked: "border-destructive/40 text-destructive",
  takedown: "border-destructive/40 text-destructive",
};

export function StatusBadge({ status, label }: { status: string; label: string }) {
  return (
    <Badge variant="outline" className={cn("whitespace-nowrap", TONE[status])}>
      {label}
    </Badge>
  );
}

export function TextField({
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
