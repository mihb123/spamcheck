# Trang chủ và trang danh sách

## Mục tiêu

Cho người dùng và Google đường vào các trang số: số mới bị báo, số bị báo nhiều nhất, theo loại và theo đầu số.

## Phạm vi hiện tại

| Trang | Nội dung | Thứ tự |
|---|---|---|
| `/` | hero + ô tìm, 10 số mới nhất, 10 số bị báo nhiều nhất, link 9 loại | — |
| `/moi-nhat` | số có bình luận | `last_reported_at DESC` |
| `/bao-nhieu-nhat` | số có bình luận | `report_count DESC, last_reported_at DESC` |
| `/loai` | các loại `active` gom theo nhóm, kèm số lượng số có `top_category` = loại | theo `sort_order` |
| `/loai/<slug>` | số có `top_category` = loại | `last_reported_at DESC` |
| `/dau-so` | đầu số 4 ký tự có số VN đang hiện, chia Di động / Cố định / Khác, kèm nhà mạng + số lượng; rỗng thì `noindex` | theo đầu số |
| `/dau-so/<prefix>` | số VN có `national` bắt đầu bằng prefix (`0` + 2–5 số), kèm nhà mạng nếu suy được | `last_reported_at DESC` |

Mỗi trang có bản `/en/...`; trang danh sách số 30 số/trang, `?page=` 1–9999. `/loai/<slug>`, `/dau-so/<prefix>` có link quay về trang tổng; footer và mục "Theo loại" ở trang chủ link tới `/loai`, `/dau-so`.

## Code map

- `src/app/[locale]/page.tsx` — trang chủ, JSON-LD `WebSite` + `SearchAction` trỏ `/tim?q=`.
- `src/app/[locale]/moi-nhat/page.tsx`, `bao-nhieu-nhat/page.tsx`, `loai/[category]/page.tsx`, `dau-so/[prefix]/page.tsx`, `loai/page.tsx`, `dau-so/page.tsx` — mỗi trang một `load` (React `cache`) dùng chung cho metadata và nội dung.
- `src/components/list-page.tsx` — `ListPage` (khung), `listMetadata` (tiêu đề có "Trang n", canonical có `?page=`, `noindex` khi rỗng).
- `src/components/phone-list.tsx` — dòng số + `RiskBadge`.
- `src/components/pagination.tsx` — nút trước/sau, ẩn khi chỉ một trang.
- `src/lib/phones.ts` — `listPhones(filter, page, perPage)`, `PHONES_PER_PAGE = 30`, `parsePage`, `categoryPhoneCounts()`, `prefixPhoneCounts()` (đếm cho trang tổng).
- `src/lib/call-types.ts` — `getCatalog()`; trang loại tìm theo `call_types.slug` (cả loại đã ẩn), trang chủ và sitemap chỉ liệt kê loại `active`, gom theo nhóm.

## Luồng xử lý

1. `parsePage` sai → 404; `page > 1` mà rỗng → 404.
2. `listPhones` luôn lọc `status = 'active' AND comment_count > 0`, lấy `perPage + 1` dòng để biết `hasNext` (không đếm tổng).
3. Lọc đầu số bằng khoảng `national >= prefix AND national < prefix || ':'` (dùng index `(country, national)`).

## Dữ liệu & API

- Chỉ đọc bảng `phones` (cột tổng hợp do `refreshPhoneStats` ghi): [database_structure.md](../database_structure.md#phones).
- Không có API JSON cho danh sách.

## Quy tắc & lưu ý

- Slug loại (tiếng Việt không dấu, dùng cho cả `/en`) lấy từ `call_types.slug`; mặc định `lua-dao`, `vay-tien`, `quang-cao`, `bao-hiem`, `bat-dong-san`, `doi-no`, `khao-sat`, `an-toan`, `khac`. Slug không sửa được sau khi tạo để giữ URL đã index.
- Trang loại xếp theo `top_category`, nên một số chỉ hiện ở đúng một loại.
- Cache edge 5 phút (`s-maxage=300`) cho `/`, các trang danh sách: [seo.md](seo.md#cache).
- Trang chủ và danh sách không có sitemap riêng cho từng trang phân trang; `/loai/*` có trong `sitemaps/static.xml`, `/dau-so/*` thì không.

## Còn để lại

- Sitemap/trang mục lục cho các đầu số.
- Phân trang dạng OFFSET sẽ chậm dần ở trang sâu; chưa cần khi dữ liệu còn nhỏ.
