# Tài khoản: đăng ký, OTP, phiên DPoP

## Mục tiêu

Tài khoản không bắt buộc để bình luận; nó để hiện tên thật, tạo API key và (sau này) làm admin. Phiên đăng nhập gắn với khoá riêng của trình duyệt nên token bị lộ cũng không dùng được ở máy khác.

## Phạm vi hiện tại

- Đăng ký email + mật khẩu + tên hiển thị, tự đăng nhập, gửi OTP 6 số xác thực email.
- Đăng nhập, làm mới token im lặng, đăng xuất.
- Ảnh đại diện = ảnh Google (`users.avatar_url`, cập nhật mỗi lần đăng nhập Google), hiện ở menu tài khoản và cạnh bình luận không ẩn danh.
- Đăng nhập/đăng ký nhanh bằng Google: nút tự vẽ (spinner khi GIS chưa tải xong) ở `/dang-nhap`, `/dang-ky`, và Google One Tap hiện ở mọi trang khi chưa đăng nhập (chọn tài khoản là vào); ẩn hết khi `GOOGLE_CLIENT_ID` rỗng.
- Trang `/dang-ky`, `/dang-nhap` (`?next=`), `/xac-thuc` (`?sent=1`), menu tài khoản ở header.
- Admin = email trong `ADMIN_EMAILS` và đã xác thực; `isAdmin`, `requireAdmin` (trang `/admin`), `authenticateAdmin` (`/api/v1/admin/*`), menu tài khoản hiện mục quản trị. Tính năng admin: [moderation.md](moderation.md).
- Đổi mật khẩu `/tai-khoan/mat-khau` (đăng xuất thiết bị khác); quên mật khẩu `/quen-mat-khau` (OTP email → mật khẩu mới → tự đăng nhập, thu hồi mọi phiên cũ).
- Chưa có: đổi email, danh sách phiên, khoá tài khoản từ giao diện.

## Code map

Backend:
- `src/app/api/v1/auth/{register,login,google,token,logout,me}/route.ts`, `password/route.ts` (đổi), `password/{forgot,reset}/route.ts`., `verify-email/route.ts`, `verify-email/otp/route.ts`.
- `src/lib/auth/session.ts` — `createSession`, `rotateSession`, `revokeSession`, `authenticate`, `getCurrentUser` (cho RSC, đọc cookie), `authResponse`, `requireAdmin`, `authenticateAdmin`; cookie `sc_rt`, `REFRESH_TTL` 30 ngày.
- `src/lib/auth/dpop.ts` — `verifyDpopProof`, `signAccessToken`, `verifyAccessToken`; `ACCESS_TTL` 15 phút, proof sống 5 phút.
- `src/lib/auth/otp.ts` — `createOtp`, `verifyOtp`, `sendVerificationOtp`; `OTP_TTL` 10 phút, `OTP_MAX_ATTEMPTS` 5.
- `src/lib/auth/crypto.ts` — PBKDF2 (100 000 vòng), `randomToken`, `randomDigits`, `safeEqual`.
- `src/lib/auth/input.ts` — kiểm email, mật khẩu, tên hiển thị, `safeNext`.
- `src/lib/auth/google.ts` — `verifyGoogleCredential` (jose + JWKS Google, kiểm `aud`, `iss`, `nonce`, `email_verified`), `upsertGoogleUser`.
- `src/lib/auth/user.ts` — `isAdmin`, `publicUser`.
- `src/lib/email.ts` — `sendPasswordEmail(to, password, locale)`, `sendOtpEmail(to, code, locale, minutes, kind)` (Email Service gửi HTML + text, khung chung `layout()`; localhost thì in ra console; `kind` `account` · `takedown` · `reset`).

Frontend:
- `src/lib/client/dpop.ts` — tạo/lưu cặp khoá ES256 (IndexedDB `spamcheck.dpop-key`), `dpopProof`.
- `src/lib/client/api.ts` — `api()` tự kèm token + proof, tự refresh một lần khi 401; `login`, `register`, `logout`, `refresh`; cờ `spamcheck.signed-in`, sự kiện `spamcheck:auth`.
- `src/lib/client/use-me.ts` — hook `useMe()` (`loading` / `anon` / `user`).
- `src/components/auth/*` — form đăng ký, đăng nhập, OTP, `forgot-password-form.tsx`, `google-button.tsx` (nút giao diện riêng, nút GIS thật trong suốt phủ lên trên để nhận click, popup), `google-one-tap.tsx` (mount ở `[locale]/layout.tsx`, gọi `prompt()` khi chưa đăng nhập); `src/lib/client/google-id.ts` nạp `accounts.google.com/gsi/client` và `initialize` một lần cho cả hai; `src/components/account/account-menu.tsx`, `change-password-form.tsx`.

## Luồng xử lý

```mermaid
sequenceDiagram
  participant B as Trình duyệt
  participant S as Worker
  participant D as D1
  B->>B: tạo/đọc khoá ES256 trong IndexedDB
  B->>S: POST /auth/login + DPoP proof (htm, htu, jti, iat)
  S->>S: verifyDpopProof → jkt = thumbprint khoá
  S->>D: kiểm mật khẩu, insert sessions(jkt, hash refresh)
  S-->>B: access_token (cnf.jkt) + Set-Cookie sc_rt
  B->>S: GET /api/v1/... Authorization DPoP token + proof có ath
  S->>S: verifyAccessToken, verifyDpopProof, jkt khớp, phiên còn hạn
  Note over B,S: token hết hạn → 401 token_expired
  B->>S: POST /auth/token + proof + cookie
  S->>D: rotateSession (đổi refresh hash, kiểm jkt)
  S-->>B: access_token mới + cookie mới
```

1. Đăng ký: rate limit IP → kiểm input → kiểm DPoP → insert `users` → tạo phiên → gửi OTP (lỗi gửi chỉ log) → 201. Client chuyển `/xac-thuc?sent=1`.
2. Google: nút GIS hoặc One Tap trả ID token (`nonce` = thumbprint khoá DPoP của trình duyệt) → `POST /auth/google` + DPoP proof → kiểm token, `nonce` khớp `jkt` → tìm theo `google_sub`; chưa có thì tạo user (đã xác thực, mật khẩu ngẫu nhiên 12 ký tự) hoặc liên kết với user cùng email → tạo phiên → gửi email chứa mật khẩu (lỗi gửi chỉ log).
3. Xác thực email: `POST /verify-email/otp` với mã → `verifyOtp` → đặt `email_verified_at`.
4. Trang server (RSC) biết người dùng qua `getCurrentUser()`: tra `sessions` theo hash cookie `sc_rt`, không cần DPoP.
5. Client giữ access token trong bộ nhớ; tải lại trang thì `refresh()` lấy token mới (chỉ khi cờ `spamcheck.signed-in` bật). Refresh lỗi 401 thử lại 1 lần sau 300 ms rồi coi như đăng xuất.

## Dữ liệu & API

- Bảng `users`, `sessions`, `email_otps`, `app_secrets`, `dpop_jtis`, `rate_limits`: [database_structure.md](../database_structure.md#tài-khoản-và-xác-thực).
- Endpoint, mã lỗi, giới hạn: [api_specifications.md](../api_specifications.md#4-tài-khoản--srcappapiv1auth).

## Quy tắc & lưu ý

- Access token: JWT HS256 `typ: at+jwt`, claim `sub`, `sid`, `cnf.jkt`; khoá ký tự sinh và lưu ở `app_secrets` (`access_token_hs256`), không cần secret riêng. Xoá dòng này = mọi access token mất hiệu lực (refresh vẫn dùng được).
- DPoP proof: ES256, khoá EC P-256 công khai trong header; `htm` khớp method; `htu` khớp origin+path của request **hoặc** `siteUrl(path)`; `iat` lệch ≤ 5 phút; `jti` 8–128 ký tự, chỉ dùng một lần (lưu `dpop_jtis` 10 phút); có token thì `ath` = sha256(token).
- Refresh token xoay vòng: dùng lại token cũ → 401 `invalid_refresh_token`. Phiên gắn `jkt`, đổi khoá trình duyệt (xoá IndexedDB) là mất phiên.
- Cookie `sc_rt`: `Path=/; HttpOnly; SameSite=Lax`, thêm `Secure` khi `SITE_URL` là https.
- Mật khẩu sai và email không tồn tại cùng trả `invalid_credentials`, và vẫn chạy PBKDF2 trên hash giả để thời gian như nhau.
- OTP: mã mới vô hiệu mã cũ cùng email/purpose; sai 5 lần → `otp_blocked`, phải xin mã mới. Gửi lại tối đa 1/phút, 5/giờ mỗi user.
- Email OTP gửi từ `noreply@<host SITE_URL>`; host localhost/127.* hoặc thiếu binding `EMAIL` thì in `[otp] <email>: <mã>` (gỡ số: `[otp:takedown]`) ra log.
- Liên kết Google với tài khoản cùng email: nếu tài khoản đó chưa xác thực email thì thay mật khẩu bằng mật khẩu ngẫu nhiên (gửi qua email) và thu hồi mọi phiên (chống người khác đăng ký trước bằng email của chủ Google). Email đã liên kết với `google_sub` khác → 409 `google_account_conflict`.
- Mật khẩu ngẫu nhiên: `randomPassword(12)` (chữ + số, bỏ ký tự dễ nhầm `0O1lI`); email `Email.passwordSubject/passwordBody`; dev in `[password] <email>: <mật khẩu>` ra log.
- `password_hash = ''` (tài khoản Google tạo trước khi có mật khẩu ngẫu nhiên): đăng nhập mật khẩu luôn `invalid_credentials` (vẫn chạy PBKDF2 hash giả).
- Quên mật khẩu luôn trả `{ sent: true }` dù email có tồn tại hay không; gửi mã tối đa 1/phút, 5/giờ mỗi email (vượt thì im lặng không gửi). Đặt lại thành công thì email coi như đã xác thực. Mã gửi với `kind` `reset`, dev in `[otp:reset]`.
- `safeNext` chỉ chấp nhận đường dẫn nội bộ (bắt đầu `/`, không `//`, không `/\`).
- `GET /api/v1/auth/verify-email` cũng gửi OTP (GET có tác dụng phụ), giữ để tương thích; client dùng POST.

## Còn để lại

- Huỷ liên kết Google.
- Dọn `sessions` hết hạn; trang quản lý phiên.
