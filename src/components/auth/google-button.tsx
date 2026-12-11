"use client";

import { Loader2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { FieldError, FieldSeparator } from "@/components/ui/field";
import { useRouter } from "@/i18n/navigation";
import { safeNext } from "@/lib/auth/input";
import { googleId, setGoogleHandler } from "@/lib/client/google-id";
import { cn } from "@/lib/utils";
import { GoogleLogo } from "./google-logo";
import { useErrorMessage } from "./use-error-message";

export function GoogleButton({ clientId, next, mode }: { clientId: string; next?: string; mode: "signin" | "signup" }) {
  const t = useTranslations("Auth");
  const errorMessage = useErrorMessage();
  const router = useRouter();
  const [status, setStatus] = useState<"loading" | "ready" | "pending" | "failed">("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () =>
      setGoogleHandler("page", {
        onStart: () => {
          setError(null);
          setStatus("pending");
        },
        onSuccess: () => {
          router.replace(safeNext(next));
          router.refresh();
        },
        onError: (err) => {
          setError(errorMessage(err));
          setStatus("ready");
        },
      }),
    [next, router, errorMessage],
  );

  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el) return;
      let alive = true;
      googleId(clientId)
        .then((gsi) => {
          if (!alive) return;
          el.replaceChildren();
          gsi.renderButton(el, {
            type: "standard",
            size: "large",
            text: mode === "signup" ? "signup_with" : "signin_with",
            width: Math.min(400, Math.max(200, Math.floor(el.clientWidth))),
          });
          const frame = el.querySelector("iframe");
          if (!frame) return setStatus("ready");
          frame.addEventListener("load", () => alive && setStatus("ready"), { once: true });
          setTimeout(() => alive && setStatus((s) => (s === "loading" ? "ready" : s)), 4000);
        })
        .catch(() => {
          if (!alive) return;
          setStatus("failed");
          setError(t("errors.google_unavailable"));
        });
      return () => {
        alive = false;
      };
    },
    [clientId, mode, t],
  );

  const busy = status === "loading" || status === "pending";

  return (
    <>
      <FieldSeparator className="*:data-[slot=field-separator-content]:bg-card">{t("or")}</FieldSeparator>
      <div
        aria-busy={busy}
        className={cn(
          buttonVariants({ variant: "outline", size: "lg" }),
          "relative h-10 w-full gap-2.5 overflow-hidden focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
          busy && "cursor-progress text-muted-foreground",
          status === "failed" && "opacity-50",
        )}
      >
        {busy ? <Loader2Icon className="animate-spin" /> : <GoogleLogo className="size-[18px]" />}
        <span>{mode === "signup" ? t("googleSignUp") : t("googleSignIn")}</span>
        <div
          ref={ref}
          className={cn("absolute inset-0 flex items-center justify-center opacity-0 [color-scheme:light]", status !== "ready" && "pointer-events-none")}
        />
      </div>
      {error && <FieldError>{error}</FieldError>}
    </>
  );
}
