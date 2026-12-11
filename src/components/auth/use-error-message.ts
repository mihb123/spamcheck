"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";
import { ApiClientError } from "@/lib/client/api";

export function useErrorMessage() {
  const t = useTranslations("Auth.errors");
  return useCallback(
    (err: unknown) => {
      const code = err instanceof ApiClientError ? err.code : "network";
      return t.has(code) ? t(code) : t("generic");
    },
    [t],
  );
}
