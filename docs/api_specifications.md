# Đặc tả API

Tất cả endpoint cùng origin với site (`SITE_URL`), body JSON (`Content-Type: application/json`), phản hồi `cache-control: no-store`. Có hai nhóm với envelope khác nhau:

| Nhóm | Envelope thành công | Envelope lỗi | Helper |
|---|---|---|---|
| `/api/v1/*` | `{ "data": … }` (204 không body) | `{ "error": { "code", "message" } }` | `route`, `ok`, `ApiError` trong `src/lib/http.ts` |
| `/api/comments*` (form web) | object trực tiếp | `{ "error": "<code>" }` | `json` trong `src/lib/http.ts` |

Lỗi chung của `/api/v1`: `invalid_body` 400 (không phải JSON object), `invalid_<field>` 400, `rate_limited` 429 (kèm `retry-after`), `internal` 500.

Trang mô tả API cho người dùng cuối (vi/en, ví dụ curl): `/docs/api` (`src/app/[locale]/docs/api/page.tsx`). Khi đổi endpoint công khai thì sửa cả trang đó.

## 1. Xác thực

| Kiểu | Header | Dùng cho |
|---|---|---|
| Không | — (form có Turnstile) | `/api/comments*`, `/healthz` |
| Phiên DPoP | `Authorization: DPoP <access_token>` + `DPoP: <proof>` | `/api/v1/auth/*`, `/api/v1/api-keys*` |
| Chỉ DPoP proof (chưa có token) | `DPoP: <proof>` | `register`, `login`, `token` |
| Refresh cookie | cookie `sc_rt` | `token`, `logout` |
| API key | `Authorization: Bearer spc_…` | `/api/v1/phones/*`; `me` cũng nhận |

`authenticate(req, { apiKey })` trong `src/lib/auth/session.ts`: `deny` → dùng key thì 403 `session_only`; `only` → thiếu key thì 401 `api_key_required`. Lỗi DPoP/token: 401 `unauthorized`, `token_expired`, `invalid_token`, `dpop_required`, `invalid_dpop`, `dpop_replay`. Chi tiết luồng: [feature/auth.md](feature/auth.md).

## 2. Hệ thống

| Method | Path | Ghi chú |
|---|---|---|
| GET | `/healthz` | `ok` (text) nếu đọc được `d1_migrations`, ngược lại 503 `db error` |

## 3. Bình luận từ form web — `src/app/api/comments`

| Method | Path | Body | Phản hồi | Giới hạn |
|---|---|---|---|---|
| POST | `/api/comments` | `phone`, `username`, `category`, `content`, `deviceId`, `turnstileToken` | 201 `{ id, slug }` | 5/10 phút + 30/ngày mỗi IP |
| POST | `/api/comments/{id}/vote` | `value` (1, -1, 0 = bỏ), `deviceId` | 200 `{ helpful, unhelpful, value }` | 60/10 phút mỗi IP |

Mã lỗi: `invalid_request`, `invalid_phone`, `invalid_username`, `invalid_content`, `invalid_category`, `invalid_value` (400); `captcha_failed` (403); `not_found` (404); `phone_locked` (410); `rate_limited` (429). Có cookie `sc_rt` hợp lệ thì `username` bị thay bằng tên tài khoản và lưu `user_id`. Quy tắc nội dung: [feature/comments.md](feature/comments.md).

## 4. Tài khoản — `src/app/api/v1/auth`

| Method | Path | Xác thực | Body / ghi chú | Giới hạn |
|---|---|---|---|---|
| POST | `/api/v1/auth/register` | DPoP proof | `email`, `password` (8–128), `display_name` (2–40), `locale`; 201 + gửi OTP; 409 `email_taken` | 5/giờ mỗi IP |
| POST | `/api/v1/auth/login` | DPoP proof | `email`, `password`; 401 `invalid_credentials`, 403 `account_disabled` | 10/5 phút mỗi IP, 10/15 phút mỗi email |
| POST | `/api/v1/auth/token` | DPoP proof + cookie | xoay refresh token; 401 `invalid_refresh_token` | 60/phút mỗi IP |
| POST | `/api/v1/auth/logout` | cookie | thu hồi phiên, xoá cookie; 204 | — |
| GET | `/api/v1/auth/me` | phiên hoặc API key | `{ id, email, display_name, email_verified, is_admin }` | — |
| GET, POST | `/api/v1/auth/verify-email?locale=` | phiên | gửi lại OTP; 201 `{ sent, expires_in }`; 409 `already_verified` | 1/phút + 5/giờ mỗi user |
| POST | `/api/v1/auth/verify-email/otp` | phiên | `otp` 6 số; 400 `invalid_otp`/`otp_expired`, 429 `otp_blocked` | 10/10 phút mỗi IP |

`register`, `login`, `token` trả `{ access_token, token_type: "DPoP", expires_in: 900, user }` và đặt cookie `sc_rt`.

## 5. API key — `src/app/api/v1/api-keys`

Chỉ gọi bằng phiên DPoP (key → 403 `session_only`).

| Method | Path | Body / ghi chú | Giới hạn |
|---|---|---|---|
| GET | `/api/v1/api-keys` | danh sách key còn hiệu lực `{ id, name, prefix, last_used_at, created_at }` | — |
| POST | `/api/v1/api-keys` | `name` 1–60; 201 kèm `key` (hiện một lần); 403 `email_unverified`; 409 `too_many_keys` (> 20) | 10/giờ mỗi user |
| DELETE | `/api/v1/api-keys/{id}` | thu hồi; 204; 404 `not_found` | — |

## 6. API công khai — `src/app/api/v1/phones`

Chỉ gọi bằng API key. `{phone}` nhận mọi dạng số mà `parsePhone` hiểu (`0202…`, `+84…`, có thể URL-encode); sai → 400 `invalid_phone`.

| Method | Path | Body / query | Phản hồi | Giới hạn |
|---|---|---|---|---|
| GET | `/api/v1/phones/{phone}` | `page` 1–9999, `sort` `helpful` (mặc định) \| `new` | `{ phone: {e164, national, display, country, carrier, status, url, report_count, comment_count, risk_score, top_category, category_counts, first_reported_at, last_reported_at}, comments: [...], page, has_next }`; 20 bình luận/trang; 410 `phone_removed` | 120/phút mỗi key |
| POST | `/api/v1/phones/{phone}/comments` | `category`, `content` | 201 `{ id, url }`; tên hiển thị = tên tài khoản; 410 `phone_locked` | 10/phút + 200/ngày mỗi key |

Số chưa có trong DB vẫn trả 200 với số liệu 0 và `comments: []`.

## 7. SEO và ảnh

| Method | Path | Ghi chú |
|---|---|---|
| GET | `/robots.txt` | chặn `/api/`, `/tim`, `/en/tim` |
| GET | `/sitemap.xml` | sitemap index |
| GET | `/sitemaps/static.xml`, `/sitemaps/phones-{n}.xml` | trang tĩnh + loại; số theo khối 20 000 id |
| GET | `/og/{slug}.png?l=en` | ảnh 1200×630 |

Chi tiết: [feature/seo.md](feature/seo.md).
