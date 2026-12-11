"use client";

import { Loader2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { useErrorMessage } from "@/components/auth/use-error-message";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client/api";

export function ChangePasswordForm() {
  const t = useTranslations("Auth");
  const errorMessage = useErrorMessage();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const el = e.currentTarget;
    const form = new FormData(el);
    setPending(true);
    setError(null);
    setDone(false);
    try {
      await api("/api/v1/auth/password", {
        method: "POST",
        body: { current_password: String(form.get("current_password")), new_password: String(form.get("new_password")) },
      });
      el.reset();
      setDone(true);
    } catch (err) {
      setError(errorMessage(err));
    }
    setPending(false);
  }

  return (
    <form onSubmit={onSubmit}>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="current_password">{t("currentPassword")}</FieldLabel>
          <Input id="current_password" name="current_password" type="password" autoComplete="current-password" maxLength={128} required />
        </Field>
        <Field>
          <FieldLabel htmlFor="new_password">{t("newPassword")}</FieldLabel>
          <Input id="new_password" name="new_password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
          <FieldDescription>{t("passwordHint")}</FieldDescription>
        </Field>
        {error && <FieldError>{error}</FieldError>}
        {done && <FieldDescription>{t("passwordChanged")}</FieldDescription>}
        <Button type="submit" size="lg" disabled={pending}>
          {pending && <Loader2Icon data-icon="inline-start" className="animate-spin" />}
          {t("submitChange")}
        </Button>
      </FieldGroup>
    </form>
  );
}
