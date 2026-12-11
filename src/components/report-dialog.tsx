"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { useTurnstile } from "@/lib/client/turnstile";
import { deviceId } from "@/lib/device";
import { cn } from "@/lib/utils";

export default function ReportDialog({
  id,
  siteKey,
  open,
  onOpenChange,
  onReported,
}: {
  id: number;
  siteKey: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReported: () => void;
}) {
  const t = useTranslations("Report");
  const turnstile = useTurnstile(siteKey);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!turnstile.token || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/comments/${id}/report`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason, deviceId: deviceId(), turnstileToken: turnstile.token }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const key = `errors.${data.error ?? "unknown"}`;
        setMessage({ ok: false, text: t.has(key) ? t(key) : t("errors.unknown") });
        if (data.error === "not_found") onReported();
        return;
      }
      setMessage({ ok: true, text: t("success") });
      onReported();
    } catch {
      setMessage({ ok: false, text: t("errors.unknown") });
    } finally {
      turnstile.reset();
      setBusy(false);
    }
  }

  const sent = message?.ok === true;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          {!sent && (
            <>
              <Field>
                <FieldLabel htmlFor={`report-reason-${id}`}>{t("reason")}</FieldLabel>
                <Textarea
                  id={`report-reason-${id}`}
                  maxLength={500}
                  rows={3}
                  placeholder={t("reasonPlaceholder")}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="text-base md:text-sm"
                />
              </Field>
              <div ref={turnstile.ref} className="min-h-[65px]" />
            </>
          )}
          <p
            aria-live="polite"
            className={cn("text-sm", message ? (message.ok ? "text-success" : "text-destructive") : "text-muted-foreground")}
          >
            {message?.text ?? (turnstile.failed ? t("errors.captcha_failed") : !turnstile.token ? t("verifying") : null)}
          </p>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>{t("cancel")}</DialogClose>
            {!sent && (
              <Button type="submit" disabled={busy || !turnstile.token}>
                {busy ? t("submitting") : t("submit")}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
