"use client";

import { useLocale } from "next-intl";
import { useCallback, useRef, useState } from "react";

const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type Turnstile = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let loading: Promise<Turnstile> | null = null;

function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = TURNSTILE_SRC;
    s.async = true;
    s.addEventListener("load", () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile"))));
    s.addEventListener("error", () => {
      loading = null;
      reject(new Error("turnstile"));
    });
    document.head.appendChild(s);
  });
  return loading;
}

export function useTurnstile(siteKey: string) {
  const locale = useLocale();
  const widgetId = useRef<string | null>(null);
  const [token, setToken] = useState("");
  const [failed, setFailed] = useState(false);

  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el) return;
      let alive = true;
      loadTurnstile()
        .then((ts) => {
          if (!alive) return;
          widgetId.current = ts.render(el, {
            sitekey: siteKey,
            language: locale,
            callback: (v: string) => setToken(v),
            "expired-callback": () => setToken(""),
            "error-callback": () => setToken(""),
          });
        })
        .catch(() => alive && setFailed(true));
      return () => {
        alive = false;
        if (widgetId.current) window.turnstile?.remove(widgetId.current);
        widgetId.current = null;
        setToken("");
      };
    },
    [siteKey, locale],
  );

  const reset = useCallback(() => {
    setToken("");
    if (widgetId.current) window.turnstile?.reset(widgetId.current);
  }, []);

  return { ref, token, failed, reset };
}
