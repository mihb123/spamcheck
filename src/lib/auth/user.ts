import { env } from "cloudflare:workers";

export type AuthUser = {
  id: number;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  emailVerified: boolean;
};

export type UserRow = {
  id: number;
  email: string;
  display_name: string;
  avatar_url?: string | null;
  email_verified_at: number | null;
  status: string;
};

export function toAuthUser(r: UserRow): AuthUser {
  return { id: r.id, email: r.email, displayName: r.display_name, avatarUrl: r.avatar_url ?? null, emailVerified: r.email_verified_at !== null };
}

export function isAdmin(user: AuthUser | null | undefined): boolean {
  if (!user?.emailVerified) return false;
  const admins = (env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(user.email.toLowerCase());
}

export function publicUser(user: AuthUser) {
  return {
    id: user.id,
    email: user.email,
    display_name: user.displayName,
    avatar_url: user.avatarUrl,
    email_verified: user.emailVerified,
    is_admin: isAdmin(user),
  };
}
