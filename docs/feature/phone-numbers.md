# Số điện thoại: chuẩn hoá, URL, tìm kiếm

## Mục tiêu

Một số điện thoại có đúng một trang với URL ổn định, dù người dùng gõ hay Google thấy nó ở dạng nào (`0202 090 9801`, `+84 202…`, `84202…`).

## Phạm vi hiện tại

- Parse mọi dạng nhập về E.164, mặc định quốc gia VN.
- URL: số VN dùng dạng quốc gia (`/02020909801`), số nước ngoài dùng E.164 (`/+14155550123`).
- Slug không chuẩn → 301 về slug chuẩn (giữ `/en`).
- Số bị khoá/gỡ (`locked`, `takedown`, do admin đặt: [moderation.md](moderation.md)) → trang trả 410.
- Liệt kê biến thể của số trên trang để khớp tìm kiếm.
- Suy nhà mạng VN theo đầu số và loại đường dây (di động, cố định, tổng đài 1800/1900).
- Ô tìm kiếm ở header và trang chủ → `/tim?q=` → chuyển tới trang số.

## Code map

- `src/lib/phone.ts` — `parsePhone`, `phoneFromSlug`, `phoneFromE164`, `phonePath`, `phoneVariants`, `vnCarrier`, `vnLineType`, `isVnPrefix`; bảng `VN_CARRIERS`.
- `src/proxy.ts` — bắt `/(en/)?<số>`, 301 slug, 410 theo `getPhoneStatus`, sau đó giao cho middleware next-intl.
- `src/lib/phones.ts` — `getPhoneStatus`, `getPhoneRow`.
- `src/lib/api-phone.ts` — `phoneParam` cho API v1 (400 `invalid_phone`).
- `src/app/[locale]/tim/page.tsx` — trang tìm: parse được thì `redirect` (307), không thì báo không hợp lệ.
- `src/components/phone-search.tsx` — form GET tới `/tim` (`inputMode="tel"`).
- `next.config.ts` — mẫu route `PHONE` để gắn cache header.

## Luồng xử lý

1. `parsePhone(input)`: bỏ khoảng trắng, từ chối chuỗi rỗng, dài > 40 hoặc có chữ cái; giữ lại chữ số và `+`; phải khớp `^\+?\d{3,17}$`; `libphonenumber-js` parse với quốc gia mặc định `VN` và phải `isValid()`.
2. `fromParsed` dựng `Phone`: `e164`, `country`, `national` (chỉ chữ số), `slug`, `display` (VN: dạng quốc gia có dấu cách; nước ngoài: quốc tế), `carrier`, `lineType`.
3. Request `/<slug>` vào `src/proxy.ts`: regex `^(\/en)?\/([+%\d][^/]*)$` → `phoneFromSlug` (decode URI) → khác `phone.slug` thì 301; nếu có dòng `phones` với `status != 'active'` thì trả 410 với body do next-intl render.
4. Trang số (`[phone]/page.tsx`) tự kiểm lại và `permanentRedirect` nếu slug không chuẩn (phòng khi đi đường khác proxy).

## Dữ liệu & API

- Bảng `phones` (`e164` UNIQUE, `country`, `national`, `carrier`, `status`): [database_structure.md](../database_structure.md#phones).
- API: `{phone}` trong `/api/v1/phones/{phone}` dùng cùng `parsePhone`: [api_specifications.md](../api_specifications.md#6-api-công-khai--srcappapiv1phones).

## Quy tắc & lưu ý

- `e164` là khoá nghiệp vụ; mọi tra cứu DB dùng `e164`, không dùng slug.
- `vnCarrier` chỉ xét 3 chữ số đầu của `national`; số chuyển mạng giữ số sẽ hiện sai nhà mạng. Thêm đầu số mới: sửa `VN_CARRIERS`.
- `vnLineType`: di động `^0[35789]\d{8}$`, cố định `^02\d{8,9}$`, tổng đài `^1[89]00\d{4,6}$`.
- Biến thể VN (`phoneVariants`): national, display, nhóm 4-3-3/4-3-4 có dấu cách và dấu chấm, quốc tế, E.164, E.164 bỏ `+`.
- `/tim` có `robots: noindex` và bị chặn trong `robots.txt`.
- `isVnPrefix` (`^0\d{2,5}$`) dùng cho trang đầu số: [lists.md](lists.md).

## Còn để lại

- `phones.view_count` chưa được đếm.
- Mẫu `PHONE` trong `next.config.ts` (`0\d{6,14}|1[89]00\d{4,6}|\+\d{6,16}`) không phủ slug dạng khác; slug lạ đã bị proxy 301 trước nên chỉ ảnh hưởng header cache.
