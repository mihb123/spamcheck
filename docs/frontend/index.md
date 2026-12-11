# Frontend

Frontend nằm chung app vinext với backend: trang là React Server Component render trên Worker, chỉ phần cần tương tác mới là client component (`"use client"`). Không có SPA hay bundle riêng.

| Tài liệu | Nội dung |
|---|---|
| [architecture.md](architecture.md) | mount, server/client component, data layer, state, auth phía client, theme |
| [screens.md](screens.md) | bản đồ URL → file trang → component |

## Thư mục

```text
src/
  app/[locale]/layout.tsx   html lang, font Inter, ThemeProvider, NextIntlClientProvider, header/footer
  app/[locale]/**/page.tsx  một thư mục mỗi trang, slug tiếng Việt (dùng chung cho /en)
  app/globals.css           Tailwind v4, map token → biến shadcn (--background, --primary…)
  styles/tokens.css         mọi màu light + dark, tên theo vai trò
  components/               component trang (server trừ khi có "use client")
  components/ui/            shadcn (base-ui, style base-nova) — thêm bằng shadcn CLI, không sửa tay
  components/auth/, account/ form đăng nhập/đăng ký/OTP, menu tài khoản, quản lý API key
  components/admin/         trang /admin (tab bình luận, yêu cầu gỡ, số)
  i18n/                     routing (vi mặc định, en), Link/redirect/getPathname có locale
  lib/client/, lib/device.ts code chỉ chạy trên browser (gọi API DPoP, useMe, useTurnstile)
messages/vi.json, en.json   chuỗi giao diện, cùng bộ khoá
```

## Quy ước

- Màu: chỉ class theme (`bg-background`, `text-muted-foreground`, `bg-card`, `bg-code`, `text-risk-high`, `text-success`, `text-destructive`…). Thêm màu = thêm biến vào cả `:root` và `.dark` trong `tokens.css` rồi map trong `globals.css` (`@theme inline`). Không dùng mã màu cứng, kể cả style inline (ảnh OG là ngoại lệ, lấy màu qua `src/lib/palette.ts`).
- UI: dùng component trong `src/components/ui`; thêm bằng `pnpm dlx shadcn@latest add <tên>`. Đây là bản base-ui: dùng prop `render={<Link … />}` thay cho `asChild`.
- Icon: `lucide-react`; trong nút dùng `data-icon="inline-start"`.
- Chuỗi: không viết chữ cứng trong component; thêm khoá vào **cả** `messages/vi.json` và `messages/en.json` (cùng namespace). Server dùng `getTranslations`, client dùng `useTranslations`.
- Link nội bộ: `Link`, `redirect`, `useRouter`, `getPathname` từ `@/i18n/navigation` (tự thêm `/en`), không dùng của `next/link`.
- Trang mới: `src/app/[locale]/<slug>/page.tsx`, gọi `setRequestLocale(locale)`, có `generateMetadata` với `alternates(href, locale)`; trang riêng tư thêm `robots: { index: false }`. Trang công khai nên thêm vào `STATIC_PATHS` trong `src/app/sitemaps/[file]/route.ts`.
- Bố cục: khung nội dung `mx-auto max-w-3xl px-4 sm:px-6`, header/footer `max-w-6xl`; mobile-first.
- Không thêm comment trong code (quy ước repo, xem `CLAUDE.md`).

## Bẫy đã gặp

- `src/lib/db.ts`, `site.ts`, `turnstile.ts`, `email.ts`, `auth/user.ts` import `cloudflare:workers`: không được import (kể cả gián tiếp) từ client component. `src/lib/auth/input.ts` (`safeNext`) và `auth/crypto.ts` thì dùng được ở client.
- `oxlint --deny-warnings`: cảnh báo cũng làm đỏ CI; `react/exhaustive-deps` bật.
- `worker-configuration.d.ts` là file sinh (`make types`), không commit; `typecheck` tự sinh lại.
- Đọc `localStorage` trong render gây lệch hydration: dùng `useSyncExternalStore` với snapshot server (như `vote-buttons.tsx`) hoặc đọc trong effect/handler.
