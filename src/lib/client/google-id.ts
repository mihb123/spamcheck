"use client";

import { googleLogin, type MeUser } from "./api";
import { dpopThumbprint } from "./dpop";

const GSI_SRC = "https://accounts.google.com/gsi/client";

export type GoogleId = {
  initialize: (opts: Record<string, unknown>) => void;
  renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
  prompt: () => void;
  cancel: () => void;
};

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

export type GoogleHandler = {
  onStart?: () => void;
  onSuccess: (user: MeUser) => void;
  onError: (err: unknown) => void;
};

let scriptLoading: Promise<GoogleId> | null = null;
let ready: Promise<GoogleId> | null = null;
let pageHandler: GoogleHandler | null = null;
let defaultHandler: GoogleHandler | null = null;

function loadScript(): Promise<GoogleId> {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  scriptLoading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = GSI_SRC;
    s.async = true;
    s.addEventListener("load", () => (window.google?.accounts?.id ? resolve(window.google.accounts.id) : reject(new Error("gsi"))));
    s.addEventListener("error", () => {
      scriptLoading = null;
      s.remove();
      reject(new Error("gsi"));
    });
    document.head.appendChild(s);
  });
  return scriptLoading;
}

async function onCredential({ credential }: { credential: string }) {
  const h = pageHandler ?? defaultHandler;
  h?.onStart?.();
  try {
    const user = await googleLogin({ credential, locale: document.documentElement.lang || "vi" });
    h?.onSuccess(user);
  } catch (err) {
    h?.onError(err);
  }
}

export function googleId(clientId: string): Promise<GoogleId> {
  ready ??= Promise.all([loadScript(), dpopThumbprint()])
    .then(([gsi, nonce]) => {
      gsi.initialize({
        client_id: clientId,
        nonce,
        callback: onCredential,
        ux_mode: "popup",
        auto_select: false,
        cancel_on_tap_outside: true,
        itp_support: true,
        use_fedcm_for_prompt: true,
      });
      return gsi;
    })
    .catch((err) => {
      ready = null;
      throw err;
    });
  return ready;
}

export function setGoogleHandler(kind: "page" | "default", h: GoogleHandler | null): () => void {
  if (kind === "page") pageHandler = h;
  else defaultHandler = h;
  return () => {
    if (kind === "page" && pageHandler === h) pageHandler = null;
    if (kind === "default" && defaultHandler === h) defaultHandler = null;
  };
}
