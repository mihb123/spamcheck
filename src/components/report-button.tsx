"use client";

import { FlagIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { lazy, Suspense, useState, useSyncExternalStore } from "react";
import { readStored, writeStored } from "@/lib/device";

const ReportDialog = lazy(() => import("./report-dialog"));
const REPORTS_KEY = "spamcheck:reports";

function readReported(): number[] {
  try {
    const v: unknown = JSON.parse(readStored(REPORTS_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x): x is number => typeof x === "number") : [];
  } catch {
    return [];
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

export function ReportButton({ id, siteKey }: { id: number; siteKey: string }) {
  const t = useTranslations("Report");
  const stored = useSyncExternalStore(subscribe, () => readReported().includes(id), () => false);
  const [done, setDone] = useState(false);
  const [open, setOpen] = useState(false);
  const reported = stored || done;

  function markReported() {
    setDone(true);
    writeStored(REPORTS_KEY, JSON.stringify([...readReported().filter((x) => x !== id), id].slice(-500)));
  }

  return (
    <>
      <button
        type="button"
        disabled={reported}
        onClick={() => setOpen(true)}
        className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-60"
      >
        <FlagIcon className="size-3.5" />
        {reported ? t("done") : t("button")}
      </button>
      {open && (
        <Suspense fallback={null}>
          <ReportDialog id={id} siteKey={siteKey} open={open} onOpenChange={setOpen} onReported={markReported} />
        </Suspense>
      )}
    </>
  );
}
