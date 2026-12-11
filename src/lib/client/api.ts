import { dpopProof } from "./dpop";

export type MeUser = { id: number; email: string; display_name: string; avatar_url: string | null; email_verified: boolean; is_admin: boolean };

type AuthPayload = { access_token: string; expires_in: number; user: MeUser };

export class ApiClientError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const FLAG = "spamcheck.signed-in";
export const AUTH_EVENT = "spamcheck:auth";
const RETRY_CODES = new Set(["token_expired", "invalid_token", "unauthorized"]);

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;

function htu(path: string): string {
  const u = new URL(path, window.location.origin);
  return u.origin + u.pathname;
}

async function send(path: string, method: string, body: unknown, token: string | null): Promise<Response> {
  const headers = new Headers({ DPoP: await dpopProof(method, htu(path), token ?? undefined) });
  if (token) headers.set("Authorization", `DPoP ${token}`);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  return fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
  });
}

async function parse<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => null)) as { data?: T; error?: { code?: string; message?: string } } | null;
  if (!res.ok) throw new ApiClientError(res.status, body?.error?.code ?? "generic", body?.error?.message ?? res.statusText);
  return body?.data as T;
}

export function signedInHint(): boolean {
  return window.localStorage.getItem(FLAG) === "1";
}

export function notifyAuthChanged(): void {
  window.dispatchEvent(new Event(AUTH_EVENT));
}

function setSignedIn(v: boolean): void {
  const was = signedInHint();
  if (v) window.localStorage.setItem(FLAG, "1");
  else window.localStorage.removeItem(FLAG);
  if (was !== v) notifyAuthChanged();
}

function accept(p: AuthPayload): MeUser {
  accessToken = p.access_token;
  setSignedIn(true);
  return p.user;
}

export function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await send("/api/v1/auth/token", "POST", undefined, null);
      if (res.ok) {
        accept(await parse<AuthPayload>(res));
        return true;
      }
      if (res.status !== 401) return false;
      await new Promise((r) => setTimeout(r, 300));
    }
    accessToken = null;
    setSignedIn(false);
    return false;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = init.method ?? "GET";
  if (!accessToken && !(await refresh())) throw new ApiClientError(401, "unauthorized", "Not signed in");
  let res = await send(path, method, init.body, accessToken);
  if (res.status === 401) {
    const code = ((await res.clone().json().catch(() => null)) as { error?: { code?: string } } | null)?.error?.code ?? "";
    if (RETRY_CODES.has(code) && (await refresh())) res = await send(path, method, init.body, accessToken);
  }
  return parse<T>(res);
}

export async function login(input: { email: string; password: string }): Promise<MeUser> {
  return accept(await parse<AuthPayload>(await send("/api/v1/auth/login", "POST", input, null)));
}

export async function register(input: { email: string; password: string; display_name: string; locale: string }): Promise<MeUser> {
  return accept(await parse<AuthPayload>(await send("/api/v1/auth/register", "POST", input, null)));
}

export async function googleLogin(input: { credential: string; locale: string }): Promise<MeUser> {
  return accept(await parse<AuthPayload>(await send("/api/v1/auth/google", "POST", input, null)));
}

export async function forgotPassword(input: { email: string; locale: string }): Promise<void> {
  await parse<unknown>(await send("/api/v1/auth/password/forgot", "POST", input, null));
}

export async function resetPassword(input: { email: string; otp: string; new_password: string }): Promise<MeUser> {
  return accept(await parse<AuthPayload>(await send("/api/v1/auth/password/reset", "POST", input, null)));
}

export async function logout(): Promise<void> {
  await fetch("/api/v1/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => null);
  accessToken = null;
  setSignedIn(false);
}

export const getMe = () => api<MeUser>("/api/v1/auth/me");
