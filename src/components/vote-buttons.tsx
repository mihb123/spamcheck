"use client";

import { ThumbsDownIcon, ThumbsUpIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import { deviceId, readStored, writeStored } from "@/lib/device";

const VOTES_KEY = "spamcheck:votes";

function readVotes(): Record<string, number> {
  try {
    return JSON.parse(readStored(VOTES_KEY) || "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

export function VoteButtons({ id, helpful, unhelpful }: { id: number; helpful: number; unhelpful: number }) {
  const t = useTranslations("Comment");
  const [counts, setCounts] = useState({ helpful, unhelpful });
  const stored = useSyncExternalStore(subscribe, () => readVotes()[id] ?? 0, () => 0);
  const [override, setMine] = useState<number | null>(null);
  const mine = override ?? stored;
  const [busy, setBusy] = useState(false);

  async function vote(v: 1 | -1) {
    if (busy) return;
    const value = mine === v ? 0 : v;
    setBusy(true);
    try {
      const res = await fetch(`/api/comments/${id}/vote`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ value, deviceId: deviceId() }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { helpful: number; unhelpful: number; value: number };
      setCounts({ helpful: data.helpful, unhelpful: data.unhelpful });
      setMine(data.value);
      const votes = readVotes();
      if (data.value) votes[id] = data.value;
      else delete votes[id];
      writeStored(VOTES_KEY, JSON.stringify(votes));
    } finally {
      setBusy(false);
    }
  }

  const btn =
    "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs tabular-nums transition-colors hover:bg-muted disabled:opacity-60";
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => vote(1)}
        disabled={busy}
        aria-pressed={mine === 1}
        aria-label={t("helpful")}
        className={cn(btn, mine === 1 && "border-foreground/40 bg-muted text-foreground")}
      >
        <ThumbsUpIcon className="size-3.5" />
        {counts.helpful}
      </button>
      <button
        type="button"
        onClick={() => vote(-1)}
        disabled={busy}
        aria-pressed={mine === -1}
        aria-label={t("unhelpful")}
        className={cn(btn, mine === -1 && "border-foreground/40 bg-muted text-foreground")}
      >
        <ThumbsDownIcon className="size-3.5" />
        {counts.unhelpful}
      </button>
    </div>
  );
}
