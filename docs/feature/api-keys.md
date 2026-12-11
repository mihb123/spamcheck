# API key và API công khai

## Mục tiêu

Cho bên thứ ba (app chặn cuộc gọi, bot) tra cứu và báo số bằng một key đơn giản, không phải làm luồng DPoP.

## Phạm vi hiện tại

- Người đã đăng nhập và đã xác thực email tạo key ở `/tai-khoan/api`; key `spc_…` hiện đúng một lần, sau đó chỉ thấy 12 ký tự đầu.
- Danh sách key còn hiệu lực (tên, prefix, lần dùng cuối, ngày tạo), thu hồi có hộp xác nhận.
- Tối đa 20 key còn hiệu lực mỗi tài khoản.
- API bằng key: đọc tổng hợp + bình luận của một số, đăng bình luận dưới tên tài khoản.
- Trang tài liệu cho người dùng `/docs/api` (vi/en) có ví dụ curl.

## Code map

Backend:
- `src/lib/auth/api-keys.ts` — `createApiKey`, `listApiKeys`, `revokeApiKey`, `authenticateApiKey`; `API_KEY_PREFIX = "spc_"`, `MAX_ACTIVE_KEYS = 20`.
- `src/app/api/v1/api-keys/route.ts` (GET, POST), `src/app/api/v1/api-keys/[id]/route.ts` (DELETE) — chỉ phiên DPoP.
- `src/app/api/v1/phones/[phone]/route.ts` — GET tổng hợp + bình luận.
- `src/app/api/v1/phones/[phone]/comments/route.ts` — POST bình luận, dùng chung `createComment`.
- `src/lib/auth/session.ts` — `authenticate(req, { apiKey: "only" | "allow" | "deny" })`.

Frontend:
- `src/app/[locale]/tai-khoan/api/page.tsx` — chưa đăng nhập thì chuyển `/dang-nhap?next=/tai-khoan/api`; chưa xác thực thì hiện cảnh báo, khoá nút tạo.
- `src/components/account/api-keys-manager.tsx` — bảng key, form tạo, ô copy key mới, thu hồi.
- `src/app/[locale]/docs/api/page.tsx` — tài liệu API công khai, ví dụ lấy `siteUrl("/api/v1")`.

## Luồng xử lý

1. Tạo: `POST /api/v1/api-keys` (phiên DPoP) → yêu cầu `emailVerified` → rate limit 10/giờ → đếm key còn hiệu lực → key = `spc_` + 32 byte ngẫu nhiên base64url → lưu `prefix` (12 ký tự đầu) + `sha256(key)` → trả key một lần.
2. Gọi API: header `Authorization: Bearer spc_…` → `authenticateApiKey` tra `key_hash`, key chưa thu hồi, user `active` → cập nhật `last_used_at` nếu đã ≥ 60 giây.
3. `GET /api/v1/phones/{phone}`: rate limit 120/phút mỗi key → số bị gỡ → 410 `phone_removed`; số chưa có → số liệu 0.
4. `POST /api/v1/phones/{phone}/comments`: rate limit 10/phút + 200/ngày mỗi key → `createComment` với `username = display_name`, `userId`, `apiKeyId`, footprint từ IP + UA (không có device id).

## Dữ liệu & API

- Bảng `api_keys`, `comments.api_key_id`: [database_structure.md](../database_structure.md#api_keys).
- Endpoint, body, mã lỗi: [api_specifications.md](../api_specifications.md#5-api-key--srcappapiv1api-keys) và mục 6.

## Quy tắc & lưu ý

- Key không gọi được `/api/v1/api-keys*` và các endpoint xác thực email (403 `session_only`), để key lộ không tạo thêm key hay chiếm tài khoản. `GET /api/v1/auth/me` nhận cả key.
- API bằng key không qua Turnstile; chống lạm dụng chỉ bằng rate limit theo key và việc phải có email đã xác thực.
- Thu hồi là đặt `revoked_at`, không xoá dòng; bình luận cũ vẫn giữ `api_key_id`.
- Tài khoản `disabled` làm mọi key của nó trả 401 `invalid_api_key`.
- Đổi request/response công khai thì sửa cả `src/app/[locale]/docs/api/page.tsx` và `messages/*` namespace `ApiDocs`.

## Còn để lại

- Phân quyền theo key (chỉ đọc / được ghi), hạn dùng key.
- Endpoint danh sách số (mới nhất, theo loại) qua API.
