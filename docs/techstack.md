# Công nghệ

Phiên bản lấy từ `pnpm-lock.yaml` (11/12/2026).

## Runtime và framework

| Công nghệ | Phiên bản | Dùng để |
|---|---|---|
| Node.js | 24 (CI `actions/setup-node` 24) | chạy tool build/dev |
| pnpm | 11.6.0 (`packageManager`) | quản lý package, bật qua `corepack enable pnpm` |
| vinext | 1.4.8 (+ `@vinext/cloudflare` 1.5.1) | code kiểu Next.js App Router (`next` 16.5.1 làm API), build bằng Vite, chạy trên Workers |
| Vite | 8.4.2 (+ `@cloudflare/vite-plugin` 1.72.1, `@vitejs/plugin-rsc`) | dev server, build `dist/` (client + server) |
| React | 19.3.1 | RSC + client component |
| TypeScript | 7.0.2 | typecheck (`tsc --noEmit`) |
| Wrangler | 4.172.1 | D1 migration, sinh type binding, `wrangler dev`/`deploy` |

## Dữ liệu và bảo mật

| Công nghệ | Dùng để |
|---|---|
| Cloudflare D1 (SQLite) | toàn bộ dữ liệu, binding `DB` ([database_structure.md](database_structure.md)) |
| `jose` 6.3.1 | ký/kiểm access token HS256, DPoP proof ES256 (server + browser) |
| Web Crypto | PBKDF2-SHA256 mật khẩu, SHA-256 token/footprint, OTP ngẫu nhiên |
| `libphonenumber-js` 1.13.18 | parse/chuẩn hoá số điện thoại sang E.164 |
| `idb-keyval` 6.3.0 | lưu cặp khoá DPoP (không xuất được) trong IndexedDB |

## Giao diện

| Công nghệ | Dùng để |
|---|---|
| Tailwind CSS 4.3.5 (`@tailwindcss/postcss`) | style; màu lấy từ `src/styles/tokens.css` |
| shadcn 4.24.1 (style `base-nova`) + `@base-ui/react` 1.9.0 | component trong `src/components/ui` |
| `lucide-react` | icon |
| `next-intl` 4.17.1 | i18n vi/en, middleware locale |
| `next-themes` 0.4.6 | theme system/dark/light |
| `input-otp` 1.5.0 | ô nhập OTP 6 số |
| `next/og` (`ImageResponse`) | ảnh OG động cho trang số |

## Tích hợp ngoài

| Dịch vụ | Dùng ở | Ghi chú |
|---|---|---|
| Cloudflare Turnstile | form bình luận (`src/lib/turnstile.ts`) | local dùng test key |
| Cloudflare Email Service | gửi OTP (binding `EMAIL`, `src/lib/email.ts`) | localhost thì in OTP ra console |
| Google Fonts (Inter) | tải font khi vẽ ảnh OG (`src/app/og/[file]/route.tsx`) | lỗi mạng thì vẽ bằng font mặc định |

## Hạ tầng và công cụ

| Công cụ | Dùng để |
|---|---|
| Cloudflare Workers | chạy app (`wrangler.jsonc`, custom domain theo `SITE_URL`) |
| GitHub Actions (`ubuntu-latest`) | CI lint + typecheck + build ([deployment_guide.md](deployment_guide.md#3-ci-và-production)) |
| oxlint 1.97.0 | lint (`.oxlintrc.json`, bỏ qua `src/components/ui`) |
| `gh` CLI | PR, merge, issue trong `scripts/ship.sh` |

Chưa có framework test tự động: xem [testing.md](testing.md).
