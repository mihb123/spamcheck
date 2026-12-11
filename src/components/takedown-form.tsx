"use client";

import { CircleCheckIcon, Loader2Icon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Textarea } from "@/components/ui/textarea";
import { useTurnstile } from "@/lib/client/turnstile";
import { deviceId } from "@/lib/device";

type Step = "form" | "otp" | "done";

async function post(path: string, body: unknown): Promise<string | null> {
  try {
    const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (res.ok) return null;
    const data = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
    return data?.error?.code ?? "unknown";
  } catch {
    return "unknown";
  }
}

export function TakedownForm({ siteKey, defaultPhone }: { siteKey: string; defaultPhone: string }) {
  const t = useTranslations("Takedown");
  const locale = useLocale();
  const [step, setStep] = useState<Step>("form");
  const [phone, setPhone] = useState(defaultPhone);
  const [email, setEmail] = useState("");
  const [reason, setReason] = useState("");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const message = (code: string) => (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.unknown"));

  async function submit(e: React.FormEvent<HTMLFormElement>, token: string, reset: () => void) {
    e.preventDefault();
    if (!token || busy) return;
    setBusy(true);
    setError(null);
    const code = await post("/api/takedown", { phone, email, reason, locale, deviceId: deviceId(), turnstileToken: token });
    reset();
    setBusy(false);
    if (code) setError(message(code));
    else {
      setOtp("");
      setStep("otp");
    }
  }

  async function verify(value: string) {
    if (busy || value.length !== 6) return;
    setBusy(true);
    setError(null);
    const code = await post("/api/takedown/verify", { email, otp: value });
    setBusy(false);
    if (code) {
      setError(message(code));
      setOtp("");
    } else setStep("done");
  }

  if (step === "done") {
    return (
      <div className="flex flex-col items-start gap-3">
        <CircleCheckIcon className="size-6 text-success" />
        <h2 className="text-lg font-semibold">{t("doneTitle")}</h2>
        <p className="text-muted-foreground">{t("doneBody")}</p>
        <Button
          variant="outline"
          onClick={() => {
            setPhone("");
            setReason("");
            setStep("form");
          }}
        >
          {t("another")}
        </Button>
      </div>
    );
  }

  if (step === "otp") {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void verify(otp);
        }}
      >
        <FieldGroup>
          <div className="flex flex-col gap-1">
            <h2 className="text-lg font-semibold">{t("otpTitle")}</h2>
            <p className="text-sm text-muted-foreground">{t("otpDescription", { email })}</p>
          </div>
          <Field>
            <FieldLabel htmlFor="takedown-otp">{t("otpLabel")}</FieldLabel>
            <InputOTP id="takedown-otp" maxLength={6} inputMode="numeric" pattern="^[0-9]*$" value={otp} onChange={setOtp} onComplete={verify}>
              <InputOTPGroup>
                {Array.from({ length: 6 }, (_, i) => (
                  <InputOTPSlot key={i} index={i} className="size-11 text-lg" />
                ))}
              </InputOTPGroup>
            </InputOTP>
            {error && <FieldError>{error}</FieldError>}
          </Field>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" size="lg" disabled={busy || otp.length !== 6}>
              {busy && <Loader2Icon data-icon="inline-start" className="animate-spin" />}
              {t("confirm")}
            </Button>
            <Button
              type="button"
              size="lg"
              variant="ghost"
              onClick={() => {
                setError(null);
                setStep("form");
              }}
            >
              {t("back")}
            </Button>
          </div>
        </FieldGroup>
      </form>
    );
  }

  return <RequestForm {...{ siteKey, phone, setPhone, email, setEmail, reason, setReason, busy, error, submit }} />;
}

function RequestForm({
  siteKey,
  phone,
  setPhone,
  email,
  setEmail,
  reason,
  setReason,
  busy,
  error,
  submit,
}: {
  siteKey: string;
  phone: string;
  setPhone: (v: string) => void;
  email: string;
  setEmail: (v: string) => void;
  reason: string;
  setReason: (v: string) => void;
  busy: boolean;
  error: string | null;
  submit: (e: React.FormEvent<HTMLFormElement>, token: string, reset: () => void) => void;
}) {
  const t = useTranslations("Takedown");
  const turnstile = useTurnstile(siteKey);
  return (
    <form onSubmit={(e) => submit(e, turnstile.token, turnstile.reset)}>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="takedown-phone">{t("phone")}</FieldLabel>
          <Input
            id="takedown-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            required
            maxLength={40}
            placeholder={t("phonePlaceholder")}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="h-10 text-base sm:max-w-xs md:text-sm"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="takedown-email">{t("email")}</FieldLabel>
          <Input
            id="takedown-email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-10 text-base sm:max-w-sm md:text-sm"
          />
          <FieldDescription>{t("emailHint")}</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="takedown-reason">{t("reason")}</FieldLabel>
          <Textarea
            id="takedown-reason"
            required
            minLength={10}
            maxLength={1000}
            rows={4}
            placeholder={t("reasonPlaceholder")}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="min-h-28 text-base md:text-sm"
          />
          <FieldDescription>{t("reasonHint")}</FieldDescription>
        </Field>
        <div ref={turnstile.ref} className="min-h-[65px]" />
        {error && <FieldError>{error}</FieldError>}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button type="submit" size="lg" disabled={busy || !turnstile.token} className="h-10 px-5">
            {busy && <Loader2Icon data-icon="inline-start" className="animate-spin" />}
            {busy ? t("submitting") : t("submit")}
          </Button>
          {!turnstile.token && (
            <p aria-live="polite" className="text-sm text-muted-foreground">
              {turnstile.failed ? t("errors.captcha_failed") : t("verifying")}
            </p>
          )}
        </div>
      </FieldGroup>
    </form>
  );
}
