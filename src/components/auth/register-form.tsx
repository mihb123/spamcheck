"use client";

import { Loader2Icon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useRouter } from "@/i18n/navigation";
import { register } from "@/lib/client/api";
import { GoogleButton } from "./google-button";
import { useErrorMessage } from "./use-error-message";

export function RegisterForm({ googleClientId }: { googleClientId?: string }) {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const errorMessage = useErrorMessage();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    try {
      await register({
        display_name: String(form.get("display_name")),
        email: String(form.get("email")),
        password: String(form.get("password")),
        locale,
      });
      router.replace("/xac-thuc?sent=1");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <FieldGroup>
        {googleClientId && <GoogleButton clientId={googleClientId} mode="signup" />}
        <Field>
          <FieldLabel htmlFor="display_name">{t("displayName")}</FieldLabel>
          <Input id="display_name" name="display_name" autoComplete="nickname" minLength={2} maxLength={40} required />
          <FieldDescription>{t("displayNameHint")}</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="email">{t("email")}</FieldLabel>
          <Input id="email" name="email" type="email" autoComplete="email" maxLength={254} required />
        </Field>
        <Field>
          <FieldLabel htmlFor="password">{t("password")}</FieldLabel>
          <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
          <FieldDescription>{t("passwordHint")}</FieldDescription>
        </Field>
        {error && <FieldError>{error}</FieldError>}
        <Button type="submit" size="lg" disabled={pending}>
          {pending && <Loader2Icon data-icon="inline-start" className="animate-spin" />}
          {t("submitRegister")}
        </Button>
      </FieldGroup>
    </form>
  );
}
