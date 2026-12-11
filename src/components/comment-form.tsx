"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Combobox, ComboboxCollection, ComboboxContent, ComboboxEmpty, ComboboxGroup, ComboboxInput, ComboboxItem, ComboboxLabel, ComboboxList, ComboboxTrigger } from "@/components/ui/combobox";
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

type CallType = FormGroup["types"][number];

function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();
}

function matchType(item: CallType, query: string): boolean {
  return fold(item.name).includes(fold(query.trim()));
}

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
  const selected = groups.flatMap((g) => g.types).find((c) => c.key === category) ?? null;
  const needsDetail = !!selected?.needs_detail;
  const { token } = turnstile;

  function start() {
    if (started) return;
    setStarted(true);
    if (!username) setUsername(readStored(USERNAME_KEY));
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token || busy) return;
    if (!category) {
      setMessage({ ok: false, text: t("errors.invalid_category") });
      return;
    }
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
    <form onSubmit={submit} onFocusCapture={start} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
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
            className="h-10"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label id="comment-category-label">{t("category")}</Label>
          <Combobox
            items={groups}
            value={selected}
            onValueChange={(v: CallType | null) => {
              setCategory(v?.key ?? "");
              setMessage(null);
            }}
            itemToStringLabel={(v: CallType) => v.name}
            isItemEqualToValue={(a: CallType, b: CallType) => a.key === b.key}
            filter={matchType}
          >
            <ComboboxTrigger
              aria-labelledby="comment-category-label"
              className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-input bg-transparent px-3 text-left text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30 dark:hover:bg-input/50"
            >
              <span className={cn("truncate", !selected && "text-muted-foreground")}>{selected?.name ?? t("categoryPlaceholder")}</span>
            </ComboboxTrigger>
            <ComboboxContent className="min-w-(--anchor-width)">
              <ComboboxInput showTrigger={false} placeholder={t("categorySearch")} />
              <ComboboxEmpty>{t("categoryEmpty")}</ComboboxEmpty>
              <ComboboxList>
                {(g: FormGroup) => (
                  <ComboboxGroup key={g.id} items={g.types}>
                    {groups.length > 1 && <ComboboxLabel>{g.name}</ComboboxLabel>}
                    <ComboboxCollection>
                      {(c: CallType) => (
                        <ComboboxItem key={c.key} value={c} className="py-2 pl-2">
                          {c.name}
                        </ComboboxItem>
                      )}
                    </ComboboxCollection>
                  </ComboboxGroup>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        </div>
      </div>
      {account && (
        <div className="-mt-1 flex flex-col gap-1">
          <Label className="w-fit font-normal">
            <Checkbox checked={anonymous} onCheckedChange={(on) => setAnonymous(on)} />
            {t("postAnonymous")}
          </Label>
          <p className="text-xs text-muted-foreground">{anonymous ? t("anonymousHint") : t("asAccount")}</p>
        </div>
      )}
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
            className="h-10"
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
          rows={3}
          placeholder={t("contentPlaceholder")}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          className="min-h-20"
        />
        <p className="text-xs text-muted-foreground">{t("contentHint")}</p>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        {started && <div ref={turnstile.ref} className="min-h-[65px]" />}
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
