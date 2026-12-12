# Bản đồ màn hình

Mọi trang có bản tiếng Anh ở `/en/...`. File trang nằm trong `src/app/[locale]/`. Chưa có test tự động; kịch bản kiểm tay ở [../testing.md](../testing.md).

## Công khai

| URL | File trang | Component chính | Nghiệp vụ |
|---|---|---|---|
| `/` | `page.tsx` | `PhoneSearch`, `PhoneList` | [lists.md](../feature/lists.md) |
| `/tim?q=` | `tim/page.tsx` | `PhoneSearch`, `SimplePage` | [phone-numbers.md](../feature/phone-numbers.md) |
| `/<số>` | `[phone]/page.tsx` | `RiskBadge`, `VoteButtons`, `ReportButton`, `CommentForm`, `Pagination`, `JsonLd` | [phone-page.md](../feature/phone-page.md), [comments.md](../feature/comments.md) |
| `/moi-nhat` | `moi-nhat/page.tsx` | `ListPage` | [lists.md](../feature/lists.md) |
| `/bao-nhieu-nhat` | `bao-nhieu-nhat/page.tsx` | `ListPage` | [lists.md](../feature/lists.md) |
| `/loai` | `loai/page.tsx` | — | [lists.md](../feature/lists.md) |
| `/dau-so` | `dau-so/page.tsx` | — | [lists.md](../feature/lists.md) |
| `/loai/<slug>` | `loai/[category]/page.tsx` | `ListPage` | [lists.md](../feature/lists.md) |
| `/dau-so/<prefix>` | `dau-so/[prefix]/page.tsx` | `ListPage` | [lists.md](../feature/lists.md) |
| `/gioi-thieu` | `gioi-thieu/page.tsx` | `SimplePage` (namespace `About`) | — |
| `/dieu-khoan` | `dieu-khoan/page.tsx` | `SimplePage` (namespace `Terms`) | — |
| `/yeu-cau-go-so?so=` | `yeu-cau-go-so/page.tsx` | `TakedownForm` (form → OTP → xong) | [moderation.md](../feature/moderation.md) |
| `/docs/api` | `docs/api/page.tsx` | bảng loại, ví dụ curl | [api-keys.md](../feature/api-keys.md) |

## Tài khoản

| URL | File trang | Component chính | Nghiệp vụ |
|---|---|---|---|
| `/dang-ky` | `dang-ky/page.tsx` | `AuthCard`, `RegisterForm`, `GoogleButton` | [auth.md](../feature/auth.md) |
| `/dang-nhap?next=` | `dang-nhap/page.tsx` | `AuthCard`, `LoginForm`, `GoogleButton` | [auth.md](../feature/auth.md) |
| `/xac-thuc?sent=1` | `xac-thuc/page.tsx` | `AuthCard`, `VerifyEmailForm` | [auth.md](../feature/auth.md) |
| `/quen-mat-khau` | `quen-mat-khau/page.tsx` | `AuthCard`, `ForgotPasswordForm` | [auth.md](../feature/auth.md) |
| `/tai-khoan/mat-khau` | `tai-khoan/mat-khau/page.tsx` | `AuthCard`, `ChangePasswordForm` | [auth.md](../feature/auth.md) |
| `/tai-khoan/api` | `tai-khoan/api/page.tsx` | `ApiKeysManager` | [api-keys.md](../feature/api-keys.md) |
| `/admin?tab=&status=&q=&page=` | `admin/page.tsx` | `AdminConsole` → `CommentsPanel`, `TakedownsPanel`, `PhonesPanel`, `CallTypesPanel` | [moderation.md](../feature/moderation.md) |
| `/admin?tab=articles&id=&edit=1&view=&status=&category=&q=` | `admin/page.tsx` | `ArticlesPanel` → `ArticleList`, `ArticleDetailView` (+ `ArticleEditor`, `CategoryPicker`, `CommentsColumn`), `CategoriesPanel`, `TopicsPanel` | [writer-agent.md](../feature/writer-agent.md) |
| `/bai-viet?page=`, `/bai-viet/<slug>` (+ `/en`) | `bai-viet/page.tsx`, `bai-viet/[slug]/page.tsx` | markdown render server, `.article-body`, `ArticleAdminLink` (admin: Sửa bài) | [writer-agent.md](../feature/writer-agent.md) |
| `/admin?tab=seo&view=&from=&to=&metric=&day=&dim=` | `admin/page.tsx` | `SeoPanel` → `SeoOverview` (+ `SeoChart` nạp lười, recharts), `SeoAudit`, `SeoCrawls`, `SeoGsc` | [seo.md](../feature/seo.md#quản-lý-seo-trong-admin) |

## Khung chung

| Phần | File |
|---|---|
| Header (logo, tìm số, đổi ngôn ngữ, theme, tài khoản) | `src/components/site-header.tsx`, `locale-switcher.tsx`, `theme-toggle.tsx`, `account/account-menu.tsx` |
| Footer (giới thiệu, gỡ số, điều khoản, API) | `src/components/site-footer.tsx` |
| Trang văn bản đơn giản | `src/components/simple-page.tsx` |
| Khung trang danh sách + metadata | `src/components/list-page.tsx` |

Thêm trang mới: tạo `src/app/[locale]/<slug>/page.tsx` theo quy ước ở [index.md](index.md#quy-ước), thêm chuỗi vào `messages/{vi,en}.json`, thêm link ở footer/header nếu cần và vào bảng trên.
