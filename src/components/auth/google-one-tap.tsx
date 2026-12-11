"use client";

import { CircleAlertIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useRouter } from "@/i18n/navigation";
import { googleId, setGoogleHandler } from "@/lib/client/google-id";
import { AUTH_EVENT, signedInHint } from "@/lib/client/api";
import { useErrorMessage } from "./use-error-message";

export function GoogleOneTap({ clientId }: { clientId: string }) {
  const [anon, setAnon] = useState(false);
  const router = useRouter();
  const errorMessage = useErrorMessage();
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () =>
      setGoogleHandler("default", {
        onStart: () => setError(null),
        onSuccess: () => router.refresh(),
        onError: (err) => setError(errorMessage(err)),
      }),
    [router, errorMessage],
  );

  useEffect(() => {
    const sync = () => setAnon(!signedInHint());
    sync();
    window.addEventListener(AUTH_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(AUTH_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => {
    if (!anon) return;
    let alive = true;
    let shown: { cancel: () => void } | null = null;
    googleId(clientId)
      .then((gsi) => {
        if (!alive) return;
        gsi.prompt();
        shown = gsi;
      })
      .catch(() => null);
    return () => {
      alive = false;
      shown?.cancel();
    };
  }, [anon, clientId]);

  useEffect(() => {
    if (!error) return;
    const id = setTimeout(() => setError(null), 6000);
    return () => clearTimeout(id);
  }, [error]);

  if (!error) return null;
  return (
    <Alert variant="destructive" className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-sm shadow-lg">
      <CircleAlertIcon />
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  );
}
