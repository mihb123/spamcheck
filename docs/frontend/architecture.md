# Kiến trúc frontend

## 1. Mount

```mermaid
flowchart TD
  req["Request /en/02020909801"] --> proxy["src/proxy.ts<br/>next-intl middleware"]
  proxy --> layout["app/[locale]/layout.tsx<br/>html lang, ThemeProvider, NextIntlClientProvider"]
  layout --> header["SiteHeader<br/>PhoneSearch, LocaleSwitcher, ThemeToggle, AccountMenu"]
  layout --> page["app/[locale]/[phone]/page.tsx (RSC)"]
  layout --> footer["SiteFooter"]
  page --> client["Client island: CommentForm, VoteButtons"]
```

- `layout.tsx` kiểm `locale` hợp lệ (không thì 404) và gọi `setRequestLocale`; `generateStaticParams` trả `vi`, `en`.
- Trang server đọc D1 trực tiếp qua `src/lib/*`; HTML gửi xuống đã đủ nội dung cho SEO.
- Client component chỉ ở chỗ có tương tác: form bình luận, nút vote/báo sai, form gỡ số, menu tài khoản, đổi theme/ngôn ngữ, form auth, quản lý API key, trang admin. Hộp thoại báo sai nạp lười (`React.lazy`).

## 2. Data layer

| Dữ liệu | Đọc | Ghi |
|---|---|---|
| Số, bình luận, danh sách | RSC gọi `getPhoneRow`, `listComments`, `listPhones` | `fetch("/api/comments")`, `fetch("/api/comments/{id}/vote")` rồi `router.refresh()` hoặc cập nhật state cục bộ |
| Tài khoản, API key, admin | `useMe()` / `api()` (`src/lib/client/api.ts`) | `api()` với DPoP |
| Báo sai, yêu cầu gỡ số | — | `fetch` tới `/api/comments/{id}/report`, `/api/takedown*` kèm token Turnstile (`useTurnstile`) |
| Người dùng hiện tại ở server | `getCurrentUser()` (cookie `sc_rt`) | — |

Không có thư viện cache phía client (React Query, SWR…). Sau khi ghi, form gọi `router.refresh()` để RSC render lại.

## 3. State phía client

| State | Ở đâu |
|---|---|
| Device id | localStorage `spamcheck:device-id` (`deviceId()` trong `src/lib/device.ts`) |
| Username lần trước | localStorage `spamcheck:username` |
| Phiếu đã vote | localStorage `spamcheck:votes`, đọc bằng `useSyncExternalStore` |
| Bình luận đã báo sai | localStorage `spamcheck:reports` |
| Bộ lọc trang admin | URL query (`history.replaceState` trong `admin-console.tsx`) |
| Cờ đã đăng nhập | localStorage `spamcheck.signed-in`; đổi thì phát `spamcheck:auth` |
| Access token | biến module trong `src/lib/client/api.ts` (mất khi tải lại, lấy lại bằng refresh) |
| Khoá DPoP | IndexedDB `spamcheck.dpop-key` (idb-keyval) |
| Theme | `next-themes`, localStorage `theme`, class `.dark` trên `<html>` |

## 4. Auth phía client

- `useMe()`: cờ `spamcheck.signed-in` tắt → `anon` ngay, không gọi mạng; bật → `GET /api/v1/auth/me` (qua `api()`, tự refresh). Lắng nghe `spamcheck:auth` và `storage` để đồng bộ giữa các tab.
- `api(path, { method, body })`: chưa có token thì `refresh()`; mỗi request ký proof mới (`dpopProof(method, htu, token)`); 401 với `token_expired`/`invalid_token`/`unauthorized` thì refresh một lần và gửi lại.
- `refresh()` gộp các lần gọi đồng thời thành một promise.
- `logout()` gọi `POST /api/v1/auth/logout` (không cần DPoP), xoá token và cờ.
- Trang cần đăng nhập (`/tai-khoan/api`, `/xac-thuc`, `/admin`) kiểm ở server bằng `getCurrentUser()` và `redirect` sang `/dang-nhap?next=…`; `/admin` thêm `requireAdmin()` (404 nếu không phải admin).

Luồng server: [../feature/auth.md](../feature/auth.md).

## 5. Theme, i18n, build

- Theme: `ThemeProvider` (`attribute="class"`, `defaultTheme="system"`, `disableTransitionOnChange`); `<html suppressHydrationWarning>` để script chống nháy của next-themes đổi class trước khi hydrate.
- i18n: `localePrefix: "as-needed"` (vi không prefix, en có `/en`), `localeDetection: false` (không tự chuyển theo trình duyệt). `LocaleSwitcher` giữ nguyên đường dẫn, chỉ đổi locale.
- Font: Inter qua `next/font/google` (subset latin + vietnamese), biến `--font-sans`.
- Build: `vite build` ra `dist/client` (asset tĩnh) và `dist/server` (Worker + `wrangler.json` sinh ra). Không có PWA/service worker.
