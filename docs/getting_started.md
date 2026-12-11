# Bắt đầu

Cần Node 24 + pnpm (`corepack enable pnpm`). Không cần tài khoản Cloudflare để chạy local.

## Chạy dev

```bash
pnpm install
pnpm db:migrate          # tạo/cập nhật D1 local trong .wrangler/state
pnpm dev                 # http://localhost:5173 (vi), /en (en), /healthz → ok
```

Chạy bản build như production (workerd local, cùng D1 local):

```bash
pnpm build && pnpm start --port 8787
```

Kiểm trước khi PR: `scripts/ship.sh check` (lint + typecheck + build).

Truy vấn D1 local: `pnpm wrangler d1 execute DB --local --command "select count(*) from phones"`.

## Tài khoản, API key (local)

- Đăng ký ở `/dang-ky`; mã OTP in ra log `pnpm dev` (`[otp] email: 123456`) vì `SITE_URL` là localhost. Production gửi qua binding `EMAIL` từ `noreply@<domain SITE_URL>` (cần bật Email Service cho domain).
- Admin = email trong `ADMIN_EMAILS` (phân tách dấu phẩy, `~/.config/spamcheck/.env.deploy` hoặc `.dev.vars` local) và đã xác thực email.
- Khoá ký access token tự sinh lần đầu, lưu ở bảng `app_secrets` (không cần secret riêng).
- API key tạo ở `/tai-khoan/api`; cách gọi ở `/docs/api`.

## Đổi domain

Domain chỉ nằm ở `SITE_URL` trong `~/.config/spamcheck/.env.deploy` (mẫu `.env.deploy.example`):

```bash
SITE_URL=https://spamcheck.example.com
```

Rồi `scripts/ship.sh deploy`. Local dùng `SITE_URL` mặc định `http://localhost:5173` trong `wrangler.jsonc`.

## Deploy

```bash
mkdir -p ~/.config/spamcheck && cp .env.deploy.example ~/.config/spamcheck/.env.deploy
# điền SITE_URL, CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID
scripts/ship.sh deploy
```

Turnstile thật: đổi `TURNSTILE_SITE_KEY` rồi `pnpm wrangler secret put TURNSTILE_SECRET_KEY` (local dùng test key, không cần secret).

`deploy` checkout sạch `origin/main` vào `../spamcheck-wt/.deploy`, build, tìm/tạo D1 `spamcheck`, `wrangler d1 migrations apply --remote`, `wrangler deploy` (custom domain theo `SITE_URL`), rồi kiểm `$SITE_URL/healthz`. Thiếu `CLOUDFLARE_API_TOKEN` thì chỉ cảnh báo và thoát 0. `ship.sh merge` tự gọi `deploy`.
