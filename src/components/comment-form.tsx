"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useRouter } from "@/i18n/navigation";
import { DETAIL_MAX, DETAIL_MIN, type FormGroup } from "@/lib/categories";
import { useTurnstile } from "@/lib/client/turnstile";
import { useMe } from "@/lib/client/use-me";
import { deviceId, readStored, writeStored } from "@/lib/device";
import { cn } from "@/lib/utils";

const USERNAME_KEY = "spamcheck:username";

export function CommentForm({ phone, siteKey, groups }: { phone: string; siteKey: string; groups: FormGroup[] }) {
  const t = useTranslations("Comment");
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [category, setCategory] = useState("");
  const [detail, setDetail] = useState("");
  const [content, setContent] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [started, setStarted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const me = useMe();
  const account = me.status === "user" ? me.user : null;
  const turnstile = useTurnstile(siteKey);
  const needsDetail = groups.some((g) => g.types.some((c) => c.key === category && c.needs_detail));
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
        body: JSON.stringify({ phone, username: account?.display_name ?? username, anonymous: !!account && anonymous, category, categoryDetail: needsDetail ? detail : undefined, content, deviceId: deviceId(), turnstileToken: token }),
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
      setDetail("");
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
          value={account ? (anonymous ? t("anonymous") : account.display_name) : username}
          readOnly={!!account}
          onChange={(e) => setUsername(e.target.value)}
          className="h-10 sm:max-w-xs"
        />
        {account && (
          <>
            <Label className="mt-1 w-fit font-normal">
              <Checkbox checked={anonymous} onCheckedChange={(on) => setAnonymous(on)} />
              {t("postAnonymous")}
            </Label>
            <p className="text-xs text-muted-foreground">{anonymous ? t("anonymousHint") : t("asAccount")}</p>
          </>
        )}
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">{t("category")}</legend>
        <div className="flex flex-col gap-3">
          {groups.map((g) => (
            <div key={g.id} role="group" aria-label={g.name} className="flex flex-col gap-1.5">
              {groups.length > 1 && <span className="text-xs text-muted-foreground">{g.name}</span>}
              <div className="flex flex-wrap gap-2">
                {g.types.map((c) => (
                  <label
                    key={c.key}
                    className={cn(
                      "inline-flex h-9 cursor-pointer items-center rounded-full border px-3.5 text-sm transition-colors select-none hover:bg-muted has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                      category === c.key && "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
                    )}
                  >
                    <input
                      type="radio"
                      name="category"
                      value={c.key}
                      required
                      checked={category === c.key}
                      onChange={() => setCategory(c.key)}
                      className="sr-only"
                    />
                    {c.name}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </fieldset>
      {needsDetail && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="comment-detail">{t("detail")}</Label>
          <Input
            id="comment-detail"
            name="categoryDetail"
            required
            minLength={DETAIL_MIN}
            maxLength={DETAIL_MAX}
            autoFocus
            placeholder={t("detailPlaceholder")}
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            className="h-10 sm:max-w-md"
          />
        </div>
      )}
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
