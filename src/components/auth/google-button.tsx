"use client";

import { useLocale, useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useCallback, useState } from "react";
import { FieldError, FieldSeparator } from "@/components/ui/field";
import { useRouter } from "@/i18n/navigation";
import { safeNext } from "@/lib/auth/input";
import { googleLogin } from "@/lib/client/api";
import { dpopThumbprint } from "@/lib/client/dpop";
import { useErrorMessage } from "./use-error-message";

const GSI_SRC = "https://accounts.google.com/gsi/client";

type GoogleId = {
  initialize: (opts: Record<string, unknown>) => void;
  renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
};

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

let loading: Promise<GoogleId> | null = null;

function loadGsi(): Promise<GoogleId> {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = GSI_SRC;
    s.async = true;
    s.addEventListener("load", () => (window.google?.accounts?.id ? resolve(window.google.accounts.id) : reject(new Error("gsi"))));
    s.addEventListener("error", () => {
      loading = null;
      reject(new Error("gsi"));
    });
    document.head.appendChild(s);
  });
  return loading;
}

export function GoogleButton({ clientId, next, mode }: { clientId: string; next?: string; mode: "signin" | "signup" }) {
  const t = useTranslations("Auth");
  const errorMessage = useErrorMessage();
  const router = useRouter();
  const locale = useLocale();
  const { resolvedTheme } = useTheme();
  const [error, setError] = useState<string | null>(null);

  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el) return;
      let alive = true;
      Promise.all([loadGsi(), dpopThumbprint()])
        .then(([gsi, nonce]) => {
          if (!alive) return;
          gsi.initialize({
            client_id: clientId,
            nonce,
            ux_mode: "popup",
            context: mode,
            callback: async ({ credential }: { credential: string }) => {
              setError(null);
              try {
                await googleLogin({ credential, locale });
                router.replace(safeNext(next));
                router.refresh();
              } catch (err) {
                setError(errorMessage(err));
              }
            },
          });
          el.replaceChildren();
          gsi.renderButton(el, {
            type: "standard",
            theme: resolvedTheme === "dark" ? "filled_black" : "outline",
            size: "large",
            shape: "rectangular",
            text: mode === "signup" ? "signup_with" : "signin_with",
            logo_alignment: "center",
            width: Math.min(400, Math.max(200, Math.floor(el.clientWidth))),
            locale,
          });
        })
        .catch(() => alive && setError(t("errors.google_unavailable")));
      return () => {
        alive = false;
      };
    },
    [clientId, next, mode, locale, resolvedTheme, router, errorMessage, t],
  );

  return (
    <>
      <FieldSeparator className="*:data-[slot=field-separator-content]:bg-card">{t("or")}</FieldSeparator>
      <div className="flex min-h-10 w-full justify-center [color-scheme:light]" ref={ref} />
      {error && <FieldError>{error}</FieldError>}
    </>
  );
}
