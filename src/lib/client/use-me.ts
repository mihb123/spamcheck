"use client";

import { useEffect, useState } from "react";
import { AUTH_EVENT, getMe, signedInHint, type MeUser } from "./api";

export type MeState = { status: "loading" } | { status: "anon" } | { status: "user"; user: MeUser };

export function useMe(): MeState {
  const [state, setState] = useState<MeState>({ status: "loading" });
  useEffect(() => {
    let seq = 0;
    const load = () => {
      const id = ++seq;
      if (!signedInHint()) {
        setState({ status: "anon" });
        return;
      }
      getMe()
        .then((user) => id === seq && setState({ status: "user", user }))
        .catch(() => id === seq && setState({ status: "anon" }));
    };
    load();
    window.addEventListener(AUTH_EVENT, load);
    window.addEventListener("storage", load);
    return () => {
      seq++;
      window.removeEventListener(AUTH_EVENT, load);
      window.removeEventListener("storage", load);
    };
  }, []);
  return state;
}
