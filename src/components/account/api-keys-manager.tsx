"use client";

import { CheckIcon, CopyIcon, KeyRoundIcon, Loader2Icon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useErrorMessage } from "@/components/auth/use-error-message";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/client/api";

type ApiKey = { id: number; name: string; prefix: string; last_used_at: number | null; created_at: number };

export function ApiKeysManager({ canCreate }: { canCreate: boolean }) {
  const t = useTranslations("Account");
  const locale = useLocale();
  const errorMessage = useErrorMessage();
  const [keys, setKeys] = useState<ApiKey[] | null>(null);
  const [created, setCreated] = useState<{ name: string; key: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fmt = (s: number) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(s * 1000));

  const load = useCallback(() => {
    api<ApiKey[]>("/api/v1/api-keys")
      .then(setKeys)
      .catch((err) => setError(errorMessage(err)));
  }, [errorMessage]);

  useEffect(load, [load]);

  async function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const name = String(new FormData(form).get("name")).trim();
    setPending(true);
    setError(null);
    try {
      const res = await api<ApiKey & { key: string }>("/api/v1/api-keys", { method: "POST", body: { name } });
      setCreated({ name: res.name, key: res.key });
      setCopied(false);
      form.reset();
      load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  async function onRevoke(id: number) {
    setError(null);
    try {
      await api(`/api/v1/api-keys/${id}`, { method: "DELETE" });
      load();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {canCreate && (
        <Card>
          <CardHeader>
            <CardTitle>{t("createTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <form onSubmit={onCreate} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <Field className="flex-1">
                <FieldLabel htmlFor="key-name">{t("keyName")}</FieldLabel>
                <Input id="key-name" name="name" maxLength={60} required placeholder={t("keyNamePlaceholder")} />
              </Field>
              <Button type="submit" disabled={pending}>
                {pending ? <Loader2Icon data-icon="inline-start" className="animate-spin" /> : <KeyRoundIcon data-icon="inline-start" />}
                {t("create")}
              </Button>
            </form>
            {created && (
              <Alert>
                <KeyRoundIcon />
                <AlertTitle>{t("newKeyTitle", { name: created.name })}</AlertTitle>
                <AlertDescription className="flex flex-col gap-2">
                  <span>{t("newKeyDescription")}</span>
                  <div className="flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate rounded-md bg-code px-2 py-1.5 font-mono text-xs text-code-foreground">
                      {created.key}
                    </code>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        await navigator.clipboard.writeText(created.key);
                        setCopied(true);
                      }}
                    >
                      {copied ? <CheckIcon data-icon="inline-start" /> : <CopyIcon data-icon="inline-start" />}
                      {copied ? t("copied") : t("copy")}
                    </Button>
                  </div>
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
      )}
      {error && <FieldError>{error}</FieldError>}
      <Card>
        <CardHeader>
          <CardTitle>{t("listTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {keys === null ? (
            <p className="text-sm text-muted-foreground">{t("loading")}</p>
          ) : keys.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("empty")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("colName")}</TableHead>
                  <TableHead>{t("colKey")}</TableHead>
                  <TableHead className="hidden sm:table-cell">{t("colCreated")}</TableHead>
                  <TableHead className="hidden md:table-cell">{t("colLastUsed")}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {keys.map((k) => (
                  <TableRow key={k.id}>
                    <TableCell className="max-w-40 truncate font-medium">{k.name}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{k.prefix}…</TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">{fmt(k.created_at)}</TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">
                      {k.last_used_at ? fmt(k.last_used_at) : t("never")}
                    </TableCell>
                    <TableCell className="text-right">
                      <AlertDialog>
                        <AlertDialogTrigger render={<Button variant="ghost" size="sm" className="text-destructive" />}>
                          {t("revoke")}
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>{t("revokeTitle", { name: k.name })}</AlertDialogTitle>
                            <AlertDialogDescription>{t("revokeDescription")}</AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
                            <AlertDialogAction variant="destructive" onClick={() => onRevoke(k.id)}>
                              {t("revoke")}
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
