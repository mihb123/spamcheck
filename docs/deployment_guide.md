# Cài đặt và triển khai

## Yêu cầu

- Node 24 + pnpm (`make install` tự `corepack enable pnpm` nếu thiếu).
- Chạy local không cần tài khoản Cloudflare.
- Deploy: API token Cloudflare (quyền Workers, D1, DNS của domain, Email Service, Turnstile), `jq`, `curl`.
- Ship PR: `gh` đã đăng nhập.

## 1. Môi trường dev

```bash
make setup        # pnpm install + D1 local trong .wrangler/state
make dev          # http://localhost:5173 (vi), /en (en), /healthz → ok
```

| Lệnh | Việc |
|---|---|
| `make dev` | dev server Vite + workerd, hot reload |
| `make preview` | `vite build` rồi `wrangler dev` bản build trên :8787 (đổi bằng `PORT=`) |
| `make migrate` | áp migration mới vào D1 local |
| `make sql Q="select count(*) from phones"` | truy vấn D1 local |
| `make check` | lint + typecheck + build như CI ([testing.md](testing.md)) |
| `make types` | sinh lại `worker-configuration.d.ts` sau khi đổi `wrangler.jsonc` |
| `make health` | chờ `/healthz` của dev trả `ok` (`URL=` để kiểm nơi khác) |

Tài khoản local:

- Đăng ký ở `/dang-ky`; vì `SITE_URL` là localhost nên mã OTP in ra log của `make dev`: `[otp] <email>: 123456`.
- Muốn làm admin local: tạo `.dev.vars` (không commit) với `ADMIN_EMAILS=ban@example.com`, khởi động lại `make dev`, rồi xác thực email đó.
- Turnstile local dùng test key, luôn qua.
- Thử đăng nhập Google local: thêm `GOOGLE_CLIENT_ID=<client id>` vào `.dev.vars` (origin `http://localhost:5173` phải có trong OAuth client).

## 2. Biến môi trường

Biến runtime của Worker (`env.*`, khai báo trong `wrangler.jsonc` → `vars`, production ghi đè lúc deploy):

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `SITE_URL` | `http://localhost:5173` | origin duy nhất của site; **bắt buộc** khi deploy. Host localhost/127.* thì OTP in console |
| `ADMIN_EMAILS` | rỗng | danh sách email admin, phân tách dấu phẩy |
| `EMAIL_DOMAIN` | rỗng (= host của `SITE_URL`) | domain gửi email `noreply@<domain>`, phải đăng ký trong Cloudflare Email Service |
| `TURNSTILE_SITE_KEY` | `1x00000000000000000000AA` (test) | site key Turnstile hiển thị ở form |
| `GOOGLE_CLIENT_ID` | rỗng | OAuth Client ID (Web) của Google; rỗng thì ẩn nút đăng nhập Google |
| `TURNSTILE_SECRET_KEY` | — (secret) | bắt buộc khi dùng site key thật: `pnpm wrangler secret put TURNSTILE_SECRET_KEY`; thiếu mà site key là test key thì dùng test secret |
| `GSC_PROPERTY` | rỗng (= `SITE_URL/`) | property Search Console, vd `sc-domain:mihb.site` |
| `GSC_SERVICE_ACCOUNT` | — (secret) | nguyên file JSON service account có quyền xem property; thiếu thì tab SEO báo "chưa cấu hình" ([seo.md](feature/seo.md#quản-lý-seo-trong-admin)) |
| `PAGESPEED_API_KEY` | — (secret) | tuỳ chọn, API key Google để PageSpeed không bị giới hạn quota |
| `WRITER_TOKEN` | — (secret) | token chung giữa site và agent viết bài local ([writer-agent.md](feature/writer-agent.md)); thiếu thì `/api/v1/writer/*` luôn 401 |
| `WRITER_AGENT_URL` | rỗng | URL server agent local qua Cloudflare Tunnel (vd `https://writer-agent.mihb.site`); rỗng thì job chỉ nằm trong D1 chờ server lấy |

Cron: `triggers.crons` = `50 16 * * *` (23:50 giờ VN) chụp snapshot SEO. Thử local: `make preview` rồi `curl "localhost:8787/cdn-cgi/handler/scheduled?cron=50+16+*+*+*"`.

Binding: `DB` (D1 `spamcheck`), `EMAIL` (`send_email`), `ASSETS` (`dist/client`).

Biến của `scripts/ship.sh deploy`, đọc từ `~/.config/spamcheck/.env.deploy` (đổi đường dẫn bằng `SPAMCHECK_ENV_FILE`; mẫu `.env.deploy.example`, tạo bằng `make deploy-env`):

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `SITE_URL` | — | bắt buộc; quyết định custom domain route |
| `CLOUDFLARE_API_TOKEN` | — | thiếu thì deploy in cảnh báo và thoát 0 |
| `CLOUDFLARE_ACCOUNT_ID` | — | tài khoản Cloudflare |
| `D1_DATABASE_NAME` | `spamcheck` | tên D1 remote, chưa có thì tự tạo |
| `D1_DATABASE_ID` | tự tra theo tên | id D1 remote |
| `ADMIN_EMAILS`, `EMAIL_DOMAIN`, `TURNSTILE_SITE_KEY`, `GOOGLE_CLIENT_ID` | giữ giá trị trong `wrangler.jsonc` | ghi đè var tương ứng nếu khác rỗng |
| `TURNSTILE_SECRET_KEY`, `GSC_SERVICE_ACCOUNT`, `PAGESPEED_API_KEY`, `WRITER_TOKEN` | — | có thì upload làm secret của Worker mỗi lần deploy (qua file tạm `mktemp` ngoài repo, tự xoá khi script thoát) |
| `GSC_PROPERTY`, `WRITER_AGENT_URL` | giữ giá trị trong `wrangler.jsonc` | ghi đè var nếu khác rỗng |

Biến của `scripts/check.sh`: `CHECK_ALL=1` (chạy mọi bước dù không đổi file app), `CHECK_FORCE=1` (bỏ qua dấu đã xanh ở `~/.cache/spamcheck-check`), `CHECK_FILES` (danh sách file đổi, CI tự đặt).

## 3. CI và production

```mermaid
flowchart LR
  pr["ship.sh pr<br/>commit + push + gh pr create"] --> ci["GitHub Actions ci.yml<br/>check.sh lint, typecheck, build"]
  ci -->|"xanh"| merge["ship.sh merge<br/>squash merge"]
  merge --> deploy["ship.sh deploy"]
  deploy --> wt["checkout sạch origin/main<br/>../spamcheck-wt/.deploy"]
  wt --> build["check.sh build"]
  build --> d1["wrangler d1 migrations apply --remote"]
  d1 --> wd["wrangler deploy<br/>custom domain = host SITE_URL"]
  wd --> hz["curl SITE_URL/healthz"]
```

- CI (`.github/workflows/ci.yml`) chạy trên PR vào `main` và `workflow_dispatch`, `ubuntu-latest`, Node 24. Trên PR chỉ chạy bước liên quan tới file đổi (`CHECK_FILES` = diff với `HEAD^1`).
- `make deploy` = `scripts/ship.sh deploy`: luôn deploy `origin/main` (không phải thư mục đang sửa), build lại, sửa `dist/server/wrangler.json` bằng `jq` (id D1, `SITE_URL`, route custom domain), migrate D1 remote, deploy, rồi chờ `/healthz` tối đa ~60 giây.
- Kiểm production sau deploy: `make health URL=https://<domain>`.
- Hiện trạng (11/12/2026): **chưa deploy** — chưa có `CLOUDFLARE_API_TOKEN`; `ship.sh merge` bỏ qua bước deploy.
- Chưa có rollback tự động: deploy lại commit cũ bằng `pnpm wrangler rollback` hoặc revert trên `main` rồi `make deploy`. Migration D1 không tự lùi.

## 4. Đổi domain

Sửa `SITE_URL` trong `~/.config/spamcheck/.env.deploy` rồi `make deploy`. Không sửa gì trong `src/` hay `wrangler.jsonc`. Email OTP gửi từ `noreply@<host của SITE_URL>`, cần bật Email Service cho domain đó.

## 5. Lần đầu lên production

1. `make deploy-env`, điền `SITE_URL`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (+ `ADMIN_EMAILS`).
2. Tạo Turnstile widget cho domain, điền `TURNSTILE_SITE_KEY` và `TURNSTILE_SECRET_KEY` vào file deploy (deploy tự upload secret).
3. Bật Cloudflare Email Service cho domain.
4. Google Cloud Console → APIs & Services → Credentials → OAuth client ID loại *Web application*, *Authorized JavaScript origins* = `SITE_URL` (thêm `http://localhost` và `http://localhost:5173` nếu thử local); điền Client ID vào `GOOGLE_CLIENT_ID`. Không cần client secret.
5. `make deploy`, rồi gửi `https://<domain>/sitemap.xml` lên Google Search Console.
6. Tab SEO: tạo service account, bật *Google Search Console API* (và *PageSpeed Insights API* nếu dùng key), thêm email service account làm user của property; trong file deploy ghi `GSC_SERVICE_ACCOUNT='<JSON một dòng>'` (nháy đơn), `GSC_PROPERTY=sc-domain:<domain gốc>`, tuỳ chọn `PAGESPEED_API_KEY`, rồi `make deploy`.

## 6. Backup DB về Postgres local

Postgres 18 local (port 5433), thông tin trong `.env` của repo (không commit). Lần đầu tạo role (cần sudo):

```bash
sudo -u postgres psql -p 5433 -c "CREATE ROLE spamcheck LOGIN CREATEDB PASSWORD '<PGPASSWORD trong .env>'"
```

`make backup`: export D1 production ra `$BACKUP_DIR/d1-prod-<giờ>.sql.gz` (giữ 30 ngày), nạp vào DB `spamcheck`, chép thành `spamcheck_dev` để dev. `make backup FILE=<dump.sql.gz>` nạp một bản cũ.

Khôi phục D1: ưu tiên `pnpm wrangler d1 time-travel restore` (30 ngày gần nhất); ngoài ra giải nén một file `.sql.gz` rồi `pnpm wrangler d1 execute DB --remote --file <file.sql>` vào D1 trống.
