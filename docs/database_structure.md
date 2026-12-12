# Cấu trúc database (Cloudflare D1 / SQLite)

Nguồn chuẩn: `migrations/*.sql` (wrangler d1 migrations, bảng theo dõi `d1_migrations`). Đổi schema = thêm file `migrations/NNNN_<tên>.sql`, không sửa migration đã merge; local áp bằng `make migrate`, production áp trong `make deploy`.

| Migration | Nội dung |
|---|---|
| `0001_init.sql` | `users`, `sessions`, `email_otps`, `api_keys`, `rate_limits`, `phones`, `comments`, `comment_votes`, `comment_reports`, `takedown_requests` |
| `0002_auth_dpop.sql` | `app_secrets` (khoá ký access token), `dpop_jtis` (chống dùng lại DPoP proof) |
| `0003_moderation.sql` | index `idx_comments_reported` (bình luận có báo cáo), `idx_comment_reports_ip`, `idx_takedown_email` |
| `0004_google_login.sql` | cột `users.google_sub` + unique index `idx_users_google_sub` |
| `0005_call_types.sql` | `call_groups`, `call_types` (seed 9 loại cũ vào 4 nhóm); dựng lại `comments` bỏ CHECK `category`, thêm `category_detail` (`comment_votes`, `comment_reports` được sao lưu rồi tạo lại để tránh xoá theo FK) |
| `0006_avatar_anonymous.sql` | cột `users.avatar_url` (ảnh Google), `comments.is_anonymous` |
| `0008_anon_name.sql` | cột `users.anon_name` + unique index `idx_users_anon_name`; gán mã cho user đã có bình luận ẩn danh và ghi vào `comments.username` |
| `0009_seo.sql` | `seo_snapshots`, `seo_crawls`, `settings` |
| `0010_articles.sql` | `articles`, `article_revisions`, `article_comments`, `writer_sessions`, `writer_topics`, `agent_jobs` |
| `0011_article_images.sql` | `article_images`, cột `articles.cover_image_id` |
| `0012_article_categories.sql` | `article_categories` (seed 6 nhóm), cột `articles.category_id`, `article_slug_redirects`; đổi slug bài đầu tiên theo tiêu đề |

## Quy ước chung

- Thời gian là Unix giây (`INTEGER`, mặc định `unixepoch()`); hiển thị theo `Asia/Ho_Chi_Minh` (`src/lib/format.ts`).
- Không xoá mềm bằng cột chung; trạng thái nằm ở cột `status` từng bảng.
- Email so sánh không phân biệt hoa thường (`COLLATE NOCASE`) và luôn được hạ chữ thường trước khi lưu.
- Token/mã bí mật chỉ lưu dạng SHA-256 (refresh token, API key, OTP).
- "Footprint" = 32 ký tự hex đầu của `sha256(device_id + "|" + ip + "|" + user_agent)` (`clientInfo` trong `src/lib/client-info.ts`).
- Truy vấn qua `db()` (`src/lib/db.ts`) ở server; xem nhanh local: `make sql Q="..."`.

## Số điện thoại và bình luận

### `phones`

Một dòng mỗi số đã từng có bình luận; tạo trong `createComment`.

| Cột | Ghi chú |
|---|---|
| `e164` | UNIQUE, dạng `+84…` |
| `country`, `national` | mã quốc gia ISO; số dạng quốc gia chỉ chữ số (`0202…`). Index `(country, national)` cho trang đầu số |
| `carrier` | nhà mạng VN suy từ 3 số đầu (`vnCarrier`), nước ngoài để NULL |
| `status` | `active` · `locked` · `takedown` (admin đặt qua `setPhoneStatus`); khác `active` thì trang trả 410, bỏ khỏi danh sách/sitemap, không nhận bình luận |
| `comment_count` | số bình luận `visible` |
| `report_count` | bình luận `visible` khác loại `safe` |
| `risk_score` | 0–100, công thức ở [feature/phone-page.md](feature/phone-page.md) |
| `top_category`, `category_counts` | loại nhiều nhất (bỏ qua loại `weight = 0` trừ khi chỉ có loại đó); JSON `{category: count}` |
| `first_reported_at`, `last_reported_at` | bình luận `visible` cũ/mới nhất |
| `takedown_at` | thời điểm bị gỡ; về `active` thì NULL |
| `view_count` | chưa dùng |

Các cột tổng hợp chỉ được ghi bởi `refreshPhoneStats(phoneId)`; gọi lại hàm này sau mọi thay đổi trạng thái/vote của bình luận.

### `comments`

| Cột | Ghi chú |
|---|---|
| `phone_id` | FK `phones`, xoá theo |
| `user_id`, `api_key_id` | NULL khi đăng ẩn danh; có `api_key_id` khi đăng qua API |
| `username` | 2–40 ký tự; người đã đăng nhập thì là `display_name`; khi `is_anonymous = 1` là `users.anon_name` (hiện "Ẩn danh #<mã>") |
| `is_anonymous` | 1 = người đã đăng nhập chọn báo cáo ẩn danh: công khai không hiện tên/avatar, vẫn lưu `user_id` để admin thấy tài khoản |
| `category` | `call_types.key` (không FK; ứng dụng chỉ nhận loại đang `active`) |
| `category_detail` | chi tiết người dùng ghi khi loại có `needs_detail = 1` (vd "Khác"), 2–80 ký tự, đã che SĐT/email; NULL với loại khác |
| `content` | 5–2000 ký tự, đã che SĐT/email khác |
| `status` | `visible` (mặc định) · `hidden_pending` (tự ẩn do đủ báo cáo) · `hidden`, `deleted` (admin); chỉ `visible` được hiển thị và tính điểm |
| `helpful_count`, `unhelpful_count` | đếm lại từ `comment_votes` sau mỗi vote |
| `report_count` | số báo cáo sau lần admin xử lý gần nhất; admin đưa về `visible` thì về 0. Index một phần `idx_comments_reported` |
| `footprint`, `ip`, `user_agent`, `browser`, `browser_version`, `os`, `device_id`, `country` | dấu vết người đăng, chỉ admin được xem |
| `moderated_by`, `moderated_at` | admin xử lý gần nhất; báo cáo trước `moderated_at` không tính vào ngưỡng tự ẩn |

Index: `(phone_id, status, created_at)`, `(phone_id, status, helpful_count)` cho 2 kiểu sắp xếp; `(status, created_at)`, `user_id`, `footprint`, `ip` cho kiểm duyệt.

### `call_groups`, `call_types`

Danh mục loại cuộc gọi, admin sửa ở tab "Loại cuộc gọi" ([feature/moderation.md](feature/moderation.md)).

- `call_groups`: `name_vi`, `name_en`, `sort_order`. Xoá được khi không còn loại.
- `call_types`: PK `key` (giá trị lưu ở `comments.category`, API), `slug` UNIQUE (URL `/loai/<slug>`), `group_id` FK `call_groups`, `name_vi`, `name_en`, `weight` 0–1 (trọng số điểm; 0 = an toàn, không tính là báo cáo), `needs_detail` 0/1, `active` 0/1 (0 = ẩn khỏi form/trang chủ/sitemap, vẫn hiện ở bình luận cũ), `sort_order`. Không xoá; `key`, `slug` không đổi sau khi tạo (`key` = slug thay `-` bằng `_`).
- Server đọc qua `getCatalog()` (`src/lib/call-types.ts`), cache trong isolate 60 giây.

### `comment_votes`

PK `(comment_id, footprint)` → một phiếu mỗi footprint. `value` 1 (hữu ích) / -1 (không hữu ích); bỏ phiếu = xoá dòng. `user_id` hiện luôn NULL (route vote không truyền user).

### `comment_reports`, `takedown_requests`

Dùng bởi kiểm duyệt ([feature/moderation.md](feature/moderation.md)).

- `comment_reports`: UNIQUE `(comment_id, footprint)` → một báo cáo mỗi footprint; `reason` ≤ 500 ký tự; `user_id` (nếu đăng nhập), `ip`, `user_agent`, `device_id`, `country`.
- `takedown_requests`: `e164`, `phone_id` (NULL nếu số chưa có), `email`, `reason` 10–1000 ký tự, `status` `pending_email` (chờ OTP) → `pending` (chờ admin) → `approved` · `rejected`; `email_verified_at`, `admin_note`, `reviewed_by`, `reviewed_at`, dấu vết người gửi.

## Tài khoản và xác thực

### `users`

`email` UNIQUE NOCASE, `password_hash` dạng `pbkdf2-sha256$100000$<salt>$<hash>`, `display_name` 2–40 ký tự, `email_verified_at` (NULL = chưa xác thực), `status` `active` · `disabled`, `google_sub` (id Google, NULL = chưa liên kết), `avatar_url` (ảnh Google, cập nhật mỗi lần đăng nhập Google), `anon_name` (mã biệt danh ẩn danh 4–6 ký tự, UNIQUE, tạo ở lần báo cáo ẩn danh đầu tiên, không đổi). `password_hash = ''` = tài khoản Google cũ chưa có mật khẩu (tài khoản Google mới được mật khẩu ngẫu nhiên).

### `sessions`

Một dòng mỗi lần đăng nhập. `id` UUID (claim `sid` trong access token), `refresh_token_hash` UNIQUE (đổi mỗi lần refresh), `jkt` thumbprint khoá DPoP được gắn, `expires_at` (+30 ngày mỗi lần refresh), `revoked_at` (đăng xuất).

### `email_otps`

`purpose` `register` · `login` · `reset_password` · `takedown` (đang dùng `register` và `takedown`). `code_hash` = sha256(`purpose:email:code`), `attempts` tối đa 5, `expires_at` +10 phút, `used_at` (mã cũ bị đánh dấu dùng khi tạo mã mới).

### `api_keys`

`prefix` = 12 ký tự đầu của key để hiển thị, `key_hash` UNIQUE, `last_used_at` (cập nhật tối đa 1 lần/phút), `revoked_at`.

### `app_secrets`, `dpop_jtis`, `rate_limits`

- `app_secrets`: `access_token_hs256` tự sinh lần đầu cần ký token.
- `dpop_jtis`: `jti` đã dùng, giữ 10 phút.
- `rate_limits`: `key` (vd `comment:10m:<ip>`), cửa sổ cố định `window_start`, `count`, `expires_at`.

## SEO

### `seo_snapshots`

Một dòng/ngày (`day` `YYYY-MM-DD` giờ VN, khoá chính), ghi đè khi chụp lại. `metrics` JSON phẳng `{"index.indexable": 12, "psi.mobile.seo": 92, …}` (null = nguồn lỗi/thiếu), `audit` JSON mảng kết quả kiểm tra từng URL (kèm `google` từ URL Inspection), `sources` JSON trạng thái từng nguồn, `trigger` `cron` · `manual`.

### `seo_crawls`

Khoá `(day, bot, status)`: `hits` cộng dồn mỗi request bot, `last_at`, `last_path`. `bot` là nhóm UA trong `src/lib/seo/crawl.ts`.

### `settings`

Khoá–giá trị cấu hình do admin đặt: `key`, `value` (JSON), `updated_by` (FK `users`, xoá thì NULL), `updated_at`. Hiện có `seo_baseline` = `{"day": "2026-12-11", "note": "…"}`.

## Bài viết

Luồng: [feature/writer-agent.md](feature/writer-agent.md).

| Bảng | Ghi chú |
|---|---|
| `articles` | UNIQUE `(locale, slug)`; `locale` `vi` · `en`, bản en có `parent_id` = bài vi; `slug` sinh từ `title`, đổi theo `title`; `category_id` bắt buộc khi tạo/sửa/đăng (kiểm ở code), bản vi và en luôn cùng nhóm; `status` `review` · `revising` · `published` · `rejected`; `revision` = bản hiện tại; `sources` JSON `[{title, url}]`; `session_day` = ngày phiên agent viết; `published_at` giữ lần đăng đầu; `published_by` NULL khi agent tự đăng |
| `article_categories` | nhóm bài viết: `slug` UNIQUE (sinh từ `name_vi`), `name_vi`, `name_en`; admin hoặc agent tạo, chỉ xoá được khi chưa có bài |
| `article_slug_redirects` | khoá `(locale, slug)` = slug cũ của bài từng đăng → `article_id`; trang `/bai-viet/<slug cũ>` trả 308 sang slug hiện tại |
| `article_revisions` | khoá `(article_id, revision)`, mỗi lần agent nộp / admin lưu; `author` `agent` · `admin`, `note` của agent |
| `article_comments` | `quote` = đoạn admin bôi đen (NULL = comment chung), `revision` lúc comment; `status` `open` → `sent` (đã gửi agent) → `resolved` (agent nộp bản mới) |
| `writer_sessions` | khoá `day`; `session_id` UUID của session Claude trong ngày, `topics` JSON 3 đề xuất, `chosen` 1-based, `article_id`, `status` `proposed` · `writing` · `done` · `failed` |
| `writer_topics` | chủ đề admin đặt; `queued` → `used` khi agent đưa vào đề xuất |
| `article_images` | ảnh agent upload: `data` BLOB (≤ 1,5 MB), `mime` jpeg/png/webp, `alt`, `source_url`, `image_url`, `author`, `license`, `license_url`; `article_id` gắn khi bài chứa `/img/a/<id>` hoặc dùng làm bìa (`articles.cover_image_id`) |
| `agent_jobs` | `kind` `revise` · `translate`; `payload` JSON (comment gửi kèm); `status` `pending` · `running` · `done` · `failed`, `error` |

## Phía client

| Nơi lưu | Khoá | Nội dung |
|---|---|---|
| localStorage | `spamcheck:device-id` | UUID thiết bị, gửi kèm bình luận/vote |
| localStorage | `spamcheck:username` | tên đã dùng lần trước |
| localStorage | `spamcheck:votes` | `{commentId: 1 \| -1}` để tô nút vote |
| localStorage | `spamcheck:reports` | id bình luận đã báo sai |
| localStorage | `spamcheck.signed-in` | cờ "có thể đã đăng nhập" để biết có nên gọi refresh |
| localStorage | `theme` | lựa chọn của `next-themes` |
| IndexedDB (idb-keyval) | `spamcheck.dpop-key` | cặp khoá ECDSA P-256 không xuất được |
| Cookie | `sc_rt` | refresh token, HttpOnly, SameSite=Lax |
