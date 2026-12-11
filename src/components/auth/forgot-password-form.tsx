"use client";

import { Loader2Icon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { useRouter } from "@/i18n/navigation";
import { forgotPassword, resetPassword } from "@/lib/client/api";
import { useErrorMessage } from "./use-error-message";

const COOLDOWN = 60;

export function ForgotPasswordForm() {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const errorMessage = useErrorMessage();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [step, setStep] = useState<"email" | "reset">("email");
  const [otp, setOtp] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  async function requestCode(target: string) {
    setPending(true);
    setError(null);
    setInfo(null);
    try {
      await forgotPassword({ email: target, locale });
      setStep("reset");
      setCooldown(COOLDOWN);
      setInfo(t("resetSent", { email: target }));
    } catch (err) {
      setError(errorMessage(err));
    }
    setPending(false);
  }

  async function onReset(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    try {
      await resetPassword({ email, otp, new_password: String(form.get("new_password")) });
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setPending(false);
    }
  }

  if (step === "email") {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void requestCode(email);
        }}
      >
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="email">{t("email")}</FieldLabel>
            <Input id="email" name="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value.trim())} />
          </Field>
          {error && <FieldError>{error}</FieldError>}
          <Button type="submit" size="lg" disabled={pending}>
            {pending && <Loader2Icon data-icon="inline-start" className="animate-spin" />}
            {t("sendCode")}
          </Button>
        </FieldGroup>
      </form>
    );
  }

  return (
    <form onSubmit={onReset}>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="otp">{t("otpLabel")}</FieldLabel>
          <InputOTP id="otp" maxLength={6} inputMode="numeric" pattern="^[0-9]*$" autoFocus value={otp} onChange={setOtp}>
            <InputOTPGroup>
              {Array.from({ length: 6 }, (_, i) => (
                <InputOTPSlot key={i} index={i} className="size-11 text-lg" />
              ))}
            </InputOTPGroup>
          </InputOTP>
          {info && <FieldDescription>{info}</FieldDescription>}
        </Field>
        <Field>
          <FieldLabel htmlFor="new_password">{t("newPassword")}</FieldLabel>
          <Input id="new_password" name="new_password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
          <FieldDescription>{t("passwordHint")}</FieldDescription>
        </Field>
        {error && <FieldError>{error}</FieldError>}
        <Button type="submit" size="lg" disabled={pending || otp.length !== 6}>
          {pending && <Loader2Icon data-icon="inline-start" className="animate-spin" />}
          {t("submitReset")}
        </Button>
        <Button type="button" variant="ghost" disabled={pending || cooldown > 0} onClick={() => void requestCode(email)}>
          {cooldown > 0 ? t("resendIn", { seconds: cooldown }) : t("resend")}
        </Button>
        <Button
          type="button"
          variant="link"
          onClick={() => {
            setStep("email");
            setOtp("");
            setError(null);
            setInfo(null);
          }}
        >
          {t("useDifferentEmail")}
        </Button>
      </FieldGroup>
    </form>
  );
}
