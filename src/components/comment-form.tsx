"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useRouter } from "@/i18n/navigation";
import { CATEGORIES, type Category } from "@/lib/categories";
import { useTurnstile } from "@/lib/client/turnstile";
import { useMe } from "@/lib/client/use-me";
import { deviceId, readStored, writeStored } from "@/lib/device";
import { cn } from "@/lib/utils";

const USERNAME_KEY = "spamcheck:username";

export function CommentForm({ phone, siteKey }: { phone: string; siteKey: string }) {
  const t = useTranslations("Comment");
  const tc = useTranslations("Category");
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [category, setCategory] = useState<Category | "">("");
  const [content, setContent] = useState("");
  const [started, setStarted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const me = useMe();
  const account = me.status === "user" ? me.user : null;
  const turnstile = useTurnstile(siteKey);
  const { token } = turnstile;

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
      turnstile.reset();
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
      {started && <div ref={turnstile.ref} className="min-h-[65px]" />}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" size="lg" disabled={busy || !token} className="h-10 px-5">
          {busy ? t("submitting") : t("submit")}
        </Button>
        <p aria-live="polite" className={cn("text-sm", message ? (message.ok ? "text-success" : "text-destructive") : "text-muted-foreground")}>
          {message?.text ?? (turnstile.failed ? t("errors.captcha_failed") : started && !token ? t("verifying") : null)}
        </p>
      </div>
    </form>
  );
}
