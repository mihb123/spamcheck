# Đặc tả API

Tất cả endpoint cùng origin với site (`SITE_URL`), body JSON (`Content-Type: application/json`), phản hồi `cache-control: no-store`. Có hai nhóm với envelope khác nhau:

| Nhóm | Envelope thành công | Envelope lỗi | Helper |
|---|---|---|---|
| `/api/v1/*`, `/api/takedown*` | `{ "data": … }` (204 không body) | `{ "error": { "code", "message" } }` | `route`, `ok`, `ApiError` trong `src/lib/http.ts` |
| `/api/comments*` (form web) | object trực tiếp | `{ "error": "<code>" }` | `json` trong `src/lib/http.ts` |

Lỗi chung của `/api/v1`: `invalid_body` 400 (không phải JSON object), `invalid_<field>` 400, `rate_limited` 429 (kèm `retry-after`), `internal` 500.

Trang mô tả API cho người dùng cuối (vi/en, ví dụ curl): `/docs/api` (`src/app/[locale]/docs/api/page.tsx`). Khi đổi endpoint công khai thì sửa cả trang đó.

## 1. Xác thực

| Kiểu | Header | Dùng cho |
|---|---|---|
| Không | — (form có Turnstile) | `/api/comments*`, `/api/takedown*`, `/healthz` |
| Phiên DPoP | `Authorization: DPoP <access_token>` + `DPoP: <proof>` | `/api/v1/auth/*`, `/api/v1/api-keys*`, `/api/v1/admin/*` (thêm điều kiện admin) |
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
| POST | `/api/comments` | `phone`, `username`, `category`, `categoryDetail` (bắt buộc khi loại có `needs_detail`), `content`, `anonymous` (tuỳ chọn, chỉ có tác dụng khi đã đăng nhập), `deviceId`, `turnstileToken` | 201 `{ id, slug }` | 5/10 phút + 30/ngày mỗi IP |
| POST | `/api/comments/{id}/vote` | `value` (1, -1, 0 = bỏ), `deviceId` | 200 `{ helpful, unhelpful, value }` | 60/10 phút mỗi IP |
| POST | `/api/comments/{id}/report` | `reason` (tuỳ chọn, ≤ 500), `deviceId`, `turnstileToken` | 200 `{ reported: true }` | 10/10 phút + 50/ngày mỗi IP |

Mã lỗi: `invalid_request`, `invalid_phone`, `invalid_username`, `invalid_content`, `invalid_category` (loại không có hoặc đã ẩn), `invalid_detail`, `invalid_value` (400); `captcha_failed` (403); `not_found` (404, cả khi báo sai bình luận không còn hiện); `phone_locked` (410); `rate_limited` (429). Có cookie `sc_rt` hợp lệ thì `username` bị thay bằng tên tài khoản và lưu `user_id` (bình luận, báo sai). Quy tắc: [feature/comments.md](feature/comments.md), [feature/moderation.md](feature/moderation.md).

## 4. Tài khoản — `src/app/api/v1/auth`

| Method | Path | Xác thực | Body / ghi chú | Giới hạn |
|---|---|---|---|---|
| POST | `/api/v1/auth/register` | DPoP proof | `email`, `password` (8–128), `display_name` (2–40), `locale`; 201 + gửi OTP; 409 `email_taken` | 5/giờ mỗi IP |
| POST | `/api/v1/auth/login` | DPoP proof | `email`, `password`; 401 `invalid_credentials`, 403 `account_disabled` | 10/5 phút mỗi IP, 10/15 phút mỗi email |
| POST | `/api/v1/auth/google` | DPoP proof | `credential` (ID token Google, `nonce` = thumbprint khoá DPoP), `locale`; 201 tạo mới (gửi email mật khẩu ngẫu nhiên) / 200 đăng nhập; 401 `invalid_google_token`, 403 `google_email_unverified`/`account_disabled`, 404 `google_disabled`, 409 `google_account_conflict` | 20/5 phút mỗi IP |
| POST | `/api/v1/auth/token` | DPoP proof + cookie | xoay refresh token; 401 `invalid_refresh_token` | 60/phút mỗi IP |
| POST | `/api/v1/auth/logout` | cookie | thu hồi phiên, xoá cookie; 204 | — |
| GET | `/api/v1/auth/me` | phiên hoặc API key | `{ id, email, display_name, avatar_url, email_verified, is_admin }` | — |
| GET, POST | `/api/v1/auth/verify-email?locale=` | phiên | gửi lại OTP; 201 `{ sent, expires_in }`; 409 `already_verified` | 1/phút + 5/giờ mỗi user |
| POST | `/api/v1/auth/password` | phiên | `current_password`, `new_password` (8–128); 204, thu hồi phiên khác; 400 `wrong_password` | 10/15 phút mỗi user |
| POST | `/api/v1/auth/password/forgot` | — | `email`, `locale`; luôn 200 `{ sent, expires_in }` | 10/giờ mỗi IP; gửi 1/phút + 5/giờ mỗi email |
| POST | `/api/v1/auth/password/reset` | DPoP proof | `email`, `otp`, `new_password`; thu hồi mọi phiên, tạo phiên mới; 400 `invalid_otp`/`otp_expired`, 429 `otp_blocked` | 10/10 phút mỗi IP |
| POST | `/api/v1/auth/verify-email/otp` | phiên | `otp` 6 số; 400 `invalid_otp`/`otp_expired`, 429 `otp_blocked` | 10/10 phút mỗi IP |

`register`, `login`, `google`, `password/reset`, `token` trả `{ access_token, token_type: "DPoP", expires_in: 900, user }` và đặt cookie `sc_rt`.

## 4b. Yêu cầu gỡ số — `src/app/api/takedown`

Envelope như `/api/v1` (`{ data }` / `{ error: { code, message } }`), không cần đăng nhập.

| Method | Path | Body | Phản hồi | Giới hạn |
|---|---|---|---|---|
| POST | `/api/takedown` | `phone`, `email`, `reason` (10–1000), `locale`, `deviceId`, `turnstileToken` | 202 `{ sent: true }`, gửi OTP; 403 `captcha_failed` | IP 5/giờ + 20/ngày; email 1/phút + 5/giờ |
| POST | `/api/takedown/verify` | `email`, `otp` | 200 `{ verified: true }`; 400 `invalid_otp`/`otp_expired`, 429 `otp_blocked` | 10/10 phút mỗi IP |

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
| GET | `/api/v1/phones/{phone}` | `page` 1–9999, `sort` `helpful` (mặc định) \| `new` | `{ phone: {e164, national, display, country, carrier, status, url, report_count, comment_count, risk_score, top_category, category_counts, first_reported_at, last_reported_at}, comments: [...], page, has_next }`; bình luận có `is_anonymous` (true thì `username` là mã biệt danh); 20 bình luận/trang; 410 `phone_removed` | 120/phút mỗi key |
| POST | `/api/v1/phones/{phone}/comments` | `category`, `category_detail` (2–80 ký tự, bắt buộc khi loại có `needs_detail`), `content` | 201 `{ id, url }`; tên hiển thị = tên tài khoản; 410 `phone_locked` | 10/phút + 200/ngày mỗi key |

Số chưa có trong DB vẫn trả 200 với số liệu 0 và `comments: []`.

## 7. SEO và ảnh

| Method | Path | Ghi chú |
|---|---|---|
| GET | `/robots.txt` | chặn `/api/`, `/tim`, `/en/tim` |
| GET | `/sitemap.xml` | sitemap index |
| GET | `/sitemaps/static.xml`, `/sitemaps/phones-{n}.xml` | trang tĩnh + loại; số theo khối 20 000 id |
| GET | `/og/{slug}.png?l=en` | ảnh 1200×630 |

Chi tiết: [feature/seo.md](feature/seo.md).

## 7b. Ảnh bài viết

`GET /img/a/{id}.{jpg|png|webp}` — ảnh trong D1, `cache-control: public, max-age=31536000, immutable`; không có → 404.

## 8. Admin — `src/app/api/v1/admin`

Chỉ phiên DPoP của admin (`authenticateAdmin`): API key → 403 `session_only`, không phải admin → 404 `not_found`. Danh sách nhận `page` (1–10000), `per_page` 25 \| 50 \| 100, `q` (≤ 100 ký tự; là số điện thoại thì lọc đúng số) và trả `{ items, total, page, per_page }`.

| Method | Path | Query / body | Ghi chú |
|---|---|---|---|
| GET | `/api/v1/admin/comments` | `status` `queue` (mặc định) · `hidden_pending` · `reported` · `visible` · `hidden` · `deleted` · `all`; `footprint` (32 hex), `ip` | kèm footprint, IP, UA, email người đăng, `same_footprint`, `same_ip` |
| PATCH | `/api/v1/admin/comments` | `ids` (1–100 id), `status` `visible` · `hidden` · `deleted` | `{ updated }` |
| GET | `/api/v1/admin/comments/{id}/reports` | — | tối đa 200 báo cáo mới nhất |
| GET | `/api/v1/admin/takedowns` | `status` `pending` (mặc định) · `pending_email` · `approved` · `rejected` · `all` | `q` không phải số thì tìm theo email |
| PATCH | `/api/v1/admin/takedowns/{id}` | `action` `approve` · `reject`, `note` (≤ 500) | 404 `not_found`, 409 `not_pending` |
| GET | `/api/v1/admin/phones` | `status` `blocked` (mặc định, khác active) · `locked` · `takedown` · `active` · `all` | thêm `lookup` (e164 nếu `q` là số), `hidden_count` |
| PATCH | `/api/v1/admin/phones/{phone}` | `status` `active` · `locked` · `takedown` | tạo dòng `phones` nếu chưa có |
| GET | `/api/v1/admin/call-types` | — | `{ groups, types }` gồm cả loại đã ẩn (không cache) |
| POST | `/api/v1/admin/call-types` | `slug`, `group_id`, `name_vi`, `name_en` (2–40), `weight` 0–1, `needs_detail`, `active`, `sort_order` | 201 `{ key }`; 409 `duplicate` |
| PATCH | `/api/v1/admin/call-types/{key}` | như POST, trừ `slug` | 404 `not_found` |
| POST | `/api/v1/admin/call-groups` | `name_vi`, `name_en`, `sort_order` | 201 `{ id }` |
| PATCH / DELETE | `/api/v1/admin/call-groups/{id}` | như POST / — | DELETE: 409 `group_not_empty` khi còn loại |

SEO (khoảng ngày `from`, `to` dạng `YYYY-MM-DD` giờ VN, mặc định 30 ngày tới hôm nay, tối đa 366 ngày, sai → 400 `invalid_range`):

| Method | Path | Query / body | Ghi chú |
|---|---|---|---|
| GET | `/api/v1/admin/seo` | `from`, `to` | `{ baseline, series, baseline_series, snapshot_days, crawl_since, latest, gsc, psi_key }`; `series` = `[{ day, m: { "<chỉ số>": số \| null } }]` gộp snapshot + bot crawl + Search Console theo ngày |
| PUT | `/api/v1/admin/seo/baseline` | `day` (≤ hôm nay), `note` (≤ 200) | 400 `invalid_day` |
| DELETE | `/api/v1/admin/seo/baseline` | — | 204 |
| POST | `/api/v1/admin/seo/snapshots` | — | chụp ngay (có thể ~1–2 phút vì PageSpeed), 201 `{ day, metrics, sources }`; 429 `rate_limited` nếu < 1 phút từ lần trước |
| GET | `/api/v1/admin/seo/audit` | `day` (mặc định snapshot mới nhất) | `{ day, updated_at, items }` |
| GET | `/api/v1/admin/seo/crawls` | `from`, `to` | theo bot: `hits`, `ok`, `redirect`, `client_error`, `server_error`, `last_at`, `last_path`, `baseline_hits` |
| GET | `/api/v1/admin/seo/gsc` | `dimension` `query` (mặc định) · `page`, `from`, `to` | top 100 theo click kèm số kỳ baseline; chưa cấu hình → `configured: false`; Google lỗi → 502 `gsc_error` |

Lỗi danh mục: `invalid_name`, `invalid_slug`, `invalid_weight`, `invalid_sort_order`, `invalid_group` (400).

Bài viết (admin):

| Method | Path | Query / body | Ghi chú |
|---|---|---|---|
| GET | `/api/v1/admin/articles` | `status` `active` (mặc định: review + revising) · `review` · `revising` · `published` · `rejected` · `all`, `category` (id nhóm), `q` (tiêu đề/chủ đề/slug) | kèm `open_comments` |
| GET / PATCH | `/api/v1/admin/articles/{id}` | PATCH: `title` (10–120), `description` (≤ 300), `content_md` (200–60000), `category_id` (bắt buộc nếu bài chưa có nhóm) | GET: `{ article, revisions, comments, jobs, related }`; PATCH tạo bản mới `author = admin` (chỉ đổi nhóm thì không tạo bản), đổi `title` thì `slug` đổi theo. 400 `invalid_category` |
| POST | `/api/v1/admin/articles/{id}/comments` | `body` (2–4000), `quote` (≤ 2000, tuỳ chọn) | |
| DELETE | `/api/v1/admin/articles/{id}/comments/{cid}` | — | chỉ comment `open` |
| POST | `/api/v1/admin/articles/{id}/send` | — | job `revise` gồm mọi comment `open`, đẩy tới `WRITER_AGENT_URL/jobs`; `{ job, delivered }`; 409 `no_comments`, `job_pending` |
| POST | `/api/v1/admin/articles/{id}/translate` | — | job `translate` (chỉ bài vi chưa có bản en); 409 `duplicate`, `job_pending` |
| POST | `/api/v1/admin/articles/{id}/status` | `status` `published` · `rejected` | 409 `job_pending` khi đang `revising` |
| GET / POST | `/api/v1/admin/article-categories` | POST: `name_vi`, `name_en` (2–40) | GET: `{ items }` kèm `article_count`; 409 `duplicate_category` |
| PATCH / DELETE | `/api/v1/admin/article-categories/{id}` | PATCH như POST | DELETE: 409 `category_not_empty` |
| GET / POST | `/api/v1/admin/writer-topics` | POST: `title` (5–200), `note` | GET: `{ topics, sessions }` (7 phiên gần nhất) |
| DELETE | `/api/v1/admin/writer-topics/{id}` | — | |

## 9. Agent viết bài — `src/app/api/v1/writer`

Header `Authorization: Bearer <WRITER_TOKEN>` (secret Worker); sai/thiếu → 401 `unauthorized`. Chỉ CLI `scripts/writer/writer.mjs` gọi.

| Method | Path | Body | Ghi chú |
|---|---|---|---|
| GET | `/api/v1/writer/context` | — | `queued_topics`, `article_categories`, 30 `recent_articles`, `stats_7d` (loại cuộc gọi, số bị báo nhiều, tổng) |
| GET / PUT | `/api/v1/writer/sessions/{day}` | `session_id` (UUID), `topics`, `chosen`, `status`, `used_topic_ids` | upsert |
| POST | `/api/v1/writer/articles` | `title`, `description`, `content_md`, `sources`, `topic`, `category` (slug có sẵn, hoặc `Tên \| English name` để tạo nhóm), `cover_image_id?`, `session_day?`, `locale?`, `parent_id?`, `note?` | 201, `status = review`; bản en (`parent_id`) đã có thì thành cập nhật |
| GET / PUT | `/api/v1/writer/articles/{id}` | PUT như POST + `job_id`; `category` bỏ trống = giữ nhóm cũ | PUT: bản mới, đổi `title` thì `slug` đổi theo, `review` (giữ `published`), comment `sent` → `resolved`, job → `done` |
| POST | `/api/v1/writer/articles/{id}/publish` | — | agent tự đăng: chỉ khi `review`, chưa có comment/bản admin/job chạy; `published_by = NULL`. 409 `invalid_status` · `admin_reviewed` · `job_pending` |
| POST | `/api/v1/writer/images` | `data_base64`, `alt` (≥ 5), `source_url`, `image_url`, `license_url`, `license` (CC0 · Public domain · CC BY · CC BY-SA · CC BY-ND · Pexels · Unsplash · Pixabay · Freepik · StockSnap · Burst · Kaboompics), `author` | 201 `{ id, path, markdown }`; ≤ 1,5 MB, JPEG/PNG/WebP (kiểm magic bytes) |
| GET | `/api/v1/writer/jobs` | `status` `pending` (mặc định) · `running` | tối đa 50 |
| GET / PATCH | `/api/v1/writer/jobs/{id}` | PATCH: `status`, `error` | `failed` với job `revise` trả bài về `review`, comment về `open` |
| GET | `/api/v1/writer/feedback` | `day` (mặc định hôm nay) | comment, bản admin sửa (kèm bản trước), bài admin duyệt/từ chối trong ngày (bỏ bài agent tự đăng) |

