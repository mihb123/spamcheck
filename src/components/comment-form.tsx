"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useRouter } from "@/i18n/navigation";
import { CATEGORIES, type Category } from "@/lib/categories";
import { useMe } from "@/lib/client/use-me";
import { deviceId, readStored, writeStored } from "@/lib/device";
import { cn } from "@/lib/utils";

const USERNAME_KEY = "spamcheck:username";
const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type Turnstile = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let turnstileLoading: Promise<Turnstile> | null = null;

function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  turnstileLoading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = TURNSTILE_SRC;
    s.async = true;
    s.addEventListener("load", () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile"))));
    s.addEventListener("error", () => {
      turnstileLoading = null;
      reject(new Error("turnstile"));
    });
    document.head.appendChild(s);
  });
  return turnstileLoading;
}

export function CommentForm({ phone, siteKey }: { phone: string; siteKey: string }) {
  const t = useTranslations("Comment");
  const tc = useTranslations("Category");
  const locale = useLocale();
  const router = useRouter();
  const widgetRef = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const [username, setUsername] = useState("");
  const [category, setCategory] = useState<Category | "">("");
  const [content, setContent] = useState("");
  const [token, setToken] = useState("");
  const [started, setStarted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const me = useMe();
  const account = me.status === "user" ? me.user : null;

  useEffect(() => {
    if (!started) return;
    let cancelled = false;
    loadTurnstile()
      .then((ts) => {
        if (cancelled || !widgetRef.current || widgetId.current) return;
        widgetId.current = ts.render(widgetRef.current, {
          sitekey: siteKey,
          language: locale,
          callback: (v: string) => setToken(v),
          "expired-callback": () => setToken(""),
          "error-callback": () => setToken(""),
        });
      })
      .catch(() => setMessage({ ok: false, text: t("errors.captcha_failed") }));
    return () => {
      cancelled = true;
    };
  }, [started, siteKey, locale, t]);

  function start() {
    if (started) return;
    setStarted(true);
    if (!username) setUsername(readStored(USERNAME_KEY));
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone, username: account?.display_name ?? username, category, content, deviceId: deviceId(), turnstileToken: token }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const key = `errors.${data.error ?? "unknown"}`;
        setMessage({ ok: false, text: t.has(key) ? t(key) : t("errors.unknown") });
        return;
      }
      if (!account) writeStored(USERNAME_KEY, username.trim());
      setContent("");
      setCategory("");
      setMessage({ ok: true, text: t("success") });
      router.refresh();
    } finally {
      setToken("");
      if (widgetId.current) window.turnstile?.reset(widgetId.current);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} onFocusCapture={start} className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Label htmlFor="comment-username">{t("username")}</Label>
        <Input
          id="comment-username"
          name="username"
          required
          minLength={2}
          maxLength={40}
          autoComplete="nickname"
          placeholder={t("usernamePlaceholder")}
          value={account?.display_name ?? username}
          readOnly={!!account}
          onChange={(e) => setUsername(e.target.value)}
          className="h-10 sm:max-w-xs"
        />
        {account && <p className="text-xs text-muted-foreground">{t("asAccount")}</p>}
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">{t("category")}</legend>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <label
              key={c}
              className={cn(
                "inline-flex h-9 cursor-pointer items-center rounded-full border px-3.5 text-sm transition-colors select-none hover:bg-muted has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                category === c && "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
              )}
            >
              <input
                type="radio"
                name="category"
                value={c}
                required
                checked={category === c}
                onChange={() => setCategory(c)}
                className="sr-only"
              />
              {tc(c)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-col gap-2">
        <Label htmlFor="comment-content">{t("content")}</Label>
        <Textarea
          id="comment-content"
          name="content"
          required
          minLength={5}
          maxLength={2000}
          rows={4}
          placeholder={t("contentPlaceholder")}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          className="min-h-28"
        />
        <p className="text-xs text-muted-foreground">{t("contentHint")}</p>
      </div>
      <div ref={widgetRef} className={cn(started ? "min-h-[65px]" : "hidden")} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" size="lg" disabled={busy || !token} className="h-10 px-5">
          {busy ? t("submitting") : t("submit")}
        </Button>
        <p aria-live="polite" className={cn("text-sm", message ? (message.ok ? "text-success" : "text-destructive") : "text-muted-foreground")}>
          {message?.text ?? (started && !token ? t("verifying") : null)}
        </p>
      </div>
    </form>
  );
}
