# spamcheck — Plan triển khai

Website công khai báo cáo số điện thoại spam: thêm số + bình luận, SEO để người tìm số trên Google thấy trang. Song ngữ vi/en, theme system/dark/light.

## Quyết định đã chốt

| Mục | Giá trị |
|---|---|
| Framework | Code kiểu Next.js App Router, build bằng **vinext** (Vite plugin của Cloudflare), chạy **Cloudflare Workers**; khởi tạo bằng `create-vinext-app --legacy-wrangler-cloudflare-init` (giữ `wrangler.jsonc`, không dùng `cf`/`cloudflare.config.ts`); metadata luôn nằm trong `<head>` (`htmlLimitedBots: /.*/`) |
| DB | Cloudflare **D1** (SQLite), migration SQL trong `migrations/` (wrangler d1 migrations) |
| Email | Cloudflare **Email Service** (binding `send_email`); dev: in OTP ra console |
| Bot | Cloudflare **Turnstile** (dev dùng test key `1x00000000000000000000AA` / `1x0000000000000000000000000000000AA`) |
| Domain | Mặc định `spamcheck.mihb.site`, **chỉ khai báo 1 chỗ** (xem "Cấu hình domain"), đổi domain không sửa code |
| i18n | vi ở gốc `/…`, en ở `/en/…`; chuỗi UI trong `messages/{vi,en}.json`; **next-intl 4** (vinext hỗ trợ chính thức, tự nhận `src/i18n/request.ts`; `localePrefix: as-needed`, `localeDetection: false`, route `src/app/[locale]`, middleware `src/proxy.ts`) |
| UI | shadcn/ui (base-ui, style base-nova) + Tailwind v4, phong cách https://developers.openai.com/ (sidebar/topbar tối giản, chữ sạch, nhiều khoảng trắng, code block), 3 theme system/dark/light qua **next-themes** (script chống nháy, lưu localStorage) |
| Màu | Mọi màu là CSS variable trong **một file** `src/styles/tokens.css` (light + dark), đặt tên theo vai trò (`--bg`, `--fg-muted`, `--border`, `--accent`, `--danger`, `--risk-high`…), map vào theme shadcn; component không dùng mã màu cứng |
| Số điện thoại | libphonenumber-js, lưu E.164, mặc định VN; URL `/02020909801` (VN, dạng quốc gia) và `/+14155550123` (nước ngoài); trang liệt kê các biến thể (`0202 090 9801`, `+84 202 090 9801`, `84202…`) |
| Đăng ẩn danh | Không cần đăng nhập; bắt buộc username (nhớ ở localStorage); Turnstile + rate limit IP; lưu footprint: IP, user agent, trình duyệt + version, OS, device id (UUID localStorage), `cf-ipcountry` — chỉ admin xem |
| Tài khoản | Luồng như `~/quanly-phongtro/internal/auth`: email + mật khẩu → OTP email → access/refresh token gắn DPoP (`Documents/feature/security_dpop.md`), rate limit register/login/OTP; admin = `ADMIN_EMAILS` + đã xác thực |
| API key | Như oChat (`~/ochat/docs/feature/integrations.md` mục API token): tạo khi đã đăng nhập, tiền tố `spc_`, hiện 1 lần, lưu sha256, thu hồi; endpoint quản trị không gọi được bằng key; trang `/docs/api` |
| Kiểm duyệt | ≥3 footprint khác nhau báo sai → bình luận tự ẩn chờ admin; trang "Yêu cầu gỡ số" (admin duyệt → trang số trả 410, khoá báo lại); tự che SĐT/email khác trong nội dung bình luận |
| Repo | Public `mihb123/spamcheck`. CI chạy GitHub-hosted `ubuntu-latest` (repo public: free, và không để PR từ fork chạy code trên máy nhà) |

## Cấu hình domain

- Nguồn duy nhất: `SITE_URL` (vd `https://spamcheck.mihb.site`) trong `.env.deploy` (ngoài git, mẫu `.env.deploy.example`) hoặc biến môi trường.
- `scripts/ship.sh deploy` đọc `SITE_URL` → truyền cho `wrangler deploy` (var `SITE_URL` + custom domain route) — `wrangler.jsonc` không ghi domain cứng.
- Code lấy origin qua 1 helper `siteUrl()` cho canonical, hreflang, sitemap, OG, JSON-LD, email. Không chuỗi domain nào khác trong `src/`.
- Đổi domain = sửa `SITE_URL` rồi `scripts/ship.sh deploy`.

## Quy trình (giống oChat)

```bash
scripts/ship.sh new feat/<tên>     # branch từ origin/main
scripts/ship.sh check              # lint + typecheck + build phần bị đổi
scripts/ship.sh pr "feat(phone): …" "type:feature,area:phone" "Closes #n" <file…>
scripts/ship.sh merge              # chờ CI xanh, squash merge, deploy
scripts/ship.sh issue "[bug] …" "type:bug,area:…,P2" "<mô tả>"
```

- Label: `type:{bug,feature,enhancement,perf,refactor,docs,test,chore}`, `area:{phone,comment,moderation,seo,i18n,ui,auth,api,admin,infra}`, `P0/P1/P2`, `status:{needs-user,blocked}`.
- `ship.sh deploy`: checkout sạch `origin/main` vào `../spamcheck-wt/.deploy`, `wrangler d1 migrations apply --remote`, `wrangler deploy`, rồi `curl $SITE_URL/healthz`. Thiếu `CLOUDFLARE_API_TOKEN` thì in cảnh báo và bỏ qua (merge vẫn xong).
- Quy ước code: không thêm comment/docstring trong code; commit/PR/docs tiếng Việt; không commit secret; không viết file test trừ khi user yêu cầu (check = lint + typecheck + build).

## Việc cần làm

### P0 — Khung repo (tuần tự, làm trước)
- [x] Khởi tạo app vinext (App Router, TypeScript, pnpm), `wrangler.jsonc` (D1 binding `DB`, `send_email` binding, vars), chạy được `pnpm dev` local với D1 local
- [x] Tailwind v4 + shadcn/ui; `src/styles/tokens.css` (light/dark) theo phong cách developers.openai.com; theme switcher system/dark/light (không nháy khi tải)
- [x] i18n vi/en: middleware/route `/en`, `messages/{vi,en}.json`, nút đổi ngôn ngữ, `<html lang>`
- [x] Layout chung: header (logo, ô tìm số, đổi ngôn ngữ, đổi theme), footer (giới thiệu, yêu cầu gỡ số, điều khoản)
- [x] `siteUrl()` + `SITE_URL` 1 chỗ như mục "Cấu hình domain"
- [x] Migration D1 đầu tiên: `phones`, `comments`, `comment_votes`, `comment_reports`, `takedown_requests`, `users`, `sessions`, `email_otps`, `api_keys`, `rate_limits`
- [x] `scripts/ship.sh`, `scripts/check.sh`, `.github/workflows/ci.yml` (port từ `~/ochat/scripts/*`, `~/ochat/.github/workflows/ci.yml`), tạo label trên GitHub
- [x] `CLAUDE.md` (+ `AGENTS.md` symlink), `README.md`, `docs/getting_started.md` ngắn; route `/healthz`

### P1 — Số điện thoại, bình luận, SEO (area: phone, comment, seo)
- [ ] `src/lib/phone.ts`: parse/chuẩn hoá E.164, slug URL, các biến thể, nhà mạng VN theo đầu số
- [ ] Trang chủ: ô tìm/thêm số lớn, số mới báo cáo, số bị báo nhiều nhất
- [ ] Trang `/[phone]`: số + biến thể, nhãn loại tổng hợp, điểm nguy hiểm, số báo cáo, danh sách bình luận (sắp theo hữu ích/mới), form bình luận; số chưa có thì form "báo cáo số này"; slug không chuẩn → 301 về slug chuẩn
- [ ] Form bình luận: username (nhớ localStorage), chọn loại (lừa đảo, vay tiền, quảng cáo, bảo hiểm, BĐS, đòi nợ, khảo sát, an toàn, khác), nội dung, Turnstile; server: rate limit IP, lưu footprint, che SĐT/email khác trong nội dung
- [ ] Vote 👍/👎 bình luận (1 vote / footprint)
- [ ] Trang danh sách: `/moi-nhat`, `/bao-nhieu-nhat`, `/loai/[category]`, `/dau-so/[prefix]` (+ bản `/en/...`), phân trang
- [ ] SEO: `generateMetadata` theo dữ liệu số (title kiểu `0202 090 9801 – Lừa đảo, vay tiền – 12 báo cáo`), canonical, hreflang vi/en/x-default, JSON-LD (`WebPage` + `Comment`/`Review` hợp lệ + `BreadcrumbList`), OG image động theo số, `robots.txt`, sitemap index chia nhỏ (≤50k URL/file), cache edge (`s-maxage` + purge khi có bình luận mới), Core Web Vitals (ít JS ở trang số)

### P2 — Tài khoản, API key (area: auth, api) — song song với P1
- [x] Đăng ký/đăng nhập/OTP/refresh/logout/me theo luồng quanly-phongtro (DPoP, rate limit), trang `/dang-nhap`, `/dang-ky`, `/xac-thuc`
- [x] Gửi OTP qua Email Service (dev: console)
- [x] API key: trang `/tai-khoan/api`, `POST/GET/DELETE /api/v1/api-keys` (chỉ session), key `spc_…`
- [x] API công khai bằng key: `GET /api/v1/phones/{phone}` (tổng hợp + bình luận), `POST /api/v1/phones/{phone}/comments`; rate limit theo key
- [x] Trang `/docs/api` (vi/en) mô tả endpoint + ví dụ curl
- [x] Bình luận của người đã đăng nhập hiện tên tài khoản

### P3 — Kiểm duyệt, admin (area: moderation, admin) — sau P1 + P2
- [ ] Nút "Báo sai" trên bình luận; ≥3 footprint khác nhau → `hidden_pending`
- [ ] Trang `/yeu-cau-go-so`: số + lý do + email (OTP xác nhận email), Turnstile
- [ ] Admin `/admin` (ADMIN_EMAILS): hàng chờ bình luận bị báo, ẩn/hiện/xoá, xem footprint, duyệt yêu cầu gỡ → số bị khoá, trang trả 410, bỏ khỏi sitemap

### P4 — Lên production (cần user)
- [ ] User cấp `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` (quyền Workers, D1, DNS mihb.site, Email Service, Turnstile) vào `~/.config/spamcheck/.env.deploy`
- [ ] Tạo D1 remote, Turnstile site key thật, bật Email Service cho domain, deploy, kiểm `/healthz`
- [ ] Gửi sitemap lên Google Search Console (user xác minh domain)

## Tiến độ

- 11/12: chốt spec, tạo repo, bắt đầu P0
- 11/12: xong P0 — khung vinext + shadcn + next-intl + next-themes, D1 `0001_init.sql`, `scripts/{ship,check}.sh`, CI ubuntu-latest
- 11/12: xong P2 — auth email/mật khẩu + OTP + access/refresh gắn DPoP (`src/lib/auth/*`), API key `spc_`, API công khai `/api/v1/phones/*`, `/docs/api`; helper `isAdmin`/`requireAdmin`/`authenticateAdmin` cho P3
