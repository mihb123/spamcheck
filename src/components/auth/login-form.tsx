"use client";

import { Loader2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Link, useRouter } from "@/i18n/navigation";
import { safeNext } from "@/lib/auth/input";
import { login } from "@/lib/client/api";
import { GoogleButton } from "./google-button";
import { useErrorMessage } from "./use-error-message";

export function LoginForm({ next, googleClientId }: { next?: string; googleClientId?: string }) {
  const t = useTranslations("Auth");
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
      const user = await login({ email: String(form.get("email")), password: String(form.get("password")) });
      router.replace(user.email_verified ? safeNext(next) : "/xac-thuc");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="email">{t("email")}</FieldLabel>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field>
          <div className="flex items-center">
            <FieldLabel htmlFor="password">{t("password")}</FieldLabel>
            <Link href="/quen-mat-khau" className="ml-auto text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
              {t("forgotLink")}
            </Link>
          </div>
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </Field>
        {error && <FieldError>{error}</FieldError>}
        <Button type="submit" size="lg" disabled={pending}>
          {pending && <Loader2Icon data-icon="inline-start" className="animate-spin" />}
          {t("submitLogin")}
        </Button>
        {googleClientId && <GoogleButton clientId={googleClientId} next={next} mode="signin" />}
      </FieldGroup>
    </form>
  );
}
