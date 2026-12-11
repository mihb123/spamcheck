"use client";

import { Loader2Icon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { useRouter } from "@/i18n/navigation";
import { api, notifyAuthChanged } from "@/lib/client/api";
import { useErrorMessage } from "./use-error-message";

const COOLDOWN = 60;

export function VerifyEmailForm({ justSent }: { justSent: boolean }) {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const errorMessage = useErrorMessage();
  const router = useRouter();
  const [otp, setOtp] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(justSent ? COOLDOWN : 0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  async function verify(code: string) {
    if (pending || code.length !== 6) return;
    setPending(true);
    setError(null);
    setInfo(null);
    try {
      await api("/api/v1/auth/verify-email/otp", { method: "POST", body: { otp: code } });
      notifyAuthChanged();
      setInfo(t("verified"));
      router.replace("/tai-khoan/api");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setOtp("");
      setPending(false);
    }
  }

  async function resend() {
    setError(null);
    setInfo(null);
    setCooldown(COOLDOWN);
    try {
      await api(`/api/v1/auth/verify-email?locale=${locale}`, { method: "POST" });
      setInfo(t("resent"));
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void verify(otp);
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="otp">{t("otpLabel")}</FieldLabel>
          <InputOTP id="otp" maxLength={6} inputMode="numeric" pattern="^[0-9]*$" autoFocus value={otp} onChange={setOtp} onComplete={verify}>
            <InputOTPGroup>
              {Array.from({ length: 6 }, (_, i) => (
                <InputOTPSlot key={i} index={i} className="size-11 text-lg" />
              ))}
            </InputOTPGroup>
          </InputOTP>
          {info && <FieldDescription>{info}</FieldDescription>}
          {error && <FieldError>{error}</FieldError>}
        </Field>
        <Button type="submit" size="lg" disabled={pending || otp.length !== 6}>
          {pending && <Loader2Icon data-icon="inline-start" className="animate-spin" />}
          {t("submitVerify")}
        </Button>
        <Button type="button" variant="ghost" disabled={cooldown > 0} onClick={resend}>
          {cooldown > 0 ? t("resendIn", { seconds: cooldown }) : t("resend")}
        </Button>
      </FieldGroup>
    </form>
  );
}
