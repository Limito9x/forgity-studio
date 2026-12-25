# Kế Hoạch Triển Khai — BL-070: Device-First Anonymous Template Download & True Offline Local Mode

- **Backlog ID:** BL-070
- **Ngày lập:** 2026-12-25
- **Mục tiêu:** Gỡ bỏ rào cản ép đăng nhập khi sử dụng Forgity Desktop — cho phép người dùng mở app vào thẳng Local Mode, duyệt & tải (Fork) Public Cloud Templates bằng **Device Identity (`MachineKey`)** mà không cần tạo tài khoản Guest rác trong DB `Users`, đồng thời đảm bảo Local Mode không bao giờ bị đá về `/auth/login` khi có API hoặc khi token hết hạn.

---

## 1. Bảng Đối Chiếu Trước & Sau (Before vs After)

| Hạng mục | TRƯỚC | SAU (BL-070) |
| :--- | :--- | :--- |
| **Public Template Catalog & Fork Endpoints** (`api/.../Templates/`, `CloudData/`) | Thiếu `AllowAnonymous()` → chưa login bị `401 Unauthorized`, không thể xem/fork template. `GetMyLibrary` khi không truyền `machineKey` trả toàn bộ DB. | Mở `AllowAnonymous()` kèm guard chặt: chỉ cho đọc `IsPublic && ArchivedAt == null` khi chưa auth; `my-library` / `add-to-library` nhận `MachineKey` (query/body hoặc `X-Machine-Key`) và cô lập theo `MachineKey` / `OwnerUserId`. |
| **Frontend Route Guard** (`_protected.tsx`, `_layout.tsx`, `UnifiedSidebar.tsx`) | Chỉ cho `/workspaces` đi qua khi chưa login; bấm sang `/templates` hoặc `/templates/library` bị đá sang `/auth/login`. | Cho phép `/workspaces*` và `/templates*` chạy Device-First không cần login; chỉ `/admin*`, `/account*`, `/studio*` yêu cầu đăng nhập. |
| **Axios 401 Interceptor** (`api-client.ts`) | Gặp `401` luôn chạy refresh token rồi `window.location.href = '/auth/login'` kể cả khi đang ở Local Mode. | Chỉ chạy refresh khi user thực sự có `accessToken`; nếu refresh fail chỉ redirect `/auth/login` khi đang ở route yêu cầu auth, ngược lại giữ user ở nguyên trang hiện tại. Đính kèm `X-Machine-Key` nếu có. |
| **Sign Out UX** (`NavUser.tsx`) | Bấm Sign Out đá ra màn hình `/auth/login`. | Chuyển êm về `/local` (Device-First Local Mode). |

---

## 2. Phân Chia 2 Phase

1. **Phase 1 — Backend Device-First Public Template & Machine Library Endpoints (`api/`):**
   - `GetCloudTemplates.cs`, `GetTemplateContainerById.cs`, `GetCloudDataPipelineVersion.cs`, `AddTemplateToLibrary.cs`, `GetMyLibrary.cs`, `GetMyLibraryItem.cs`
   - Verify: `dotnet build api/src/Modules/Pipeline/Automation.Pipeline/Automation.Pipeline.csproj`
2. **Phase 2 — Frontend Local-First Routing, Non-Disruptive 401 & Anonymous Template Access (`app/`):**
   - `_protected.tsx`, `_protected/_layout.tsx`, `api-client.ts`, `AppProvider.tsx`, `UnifiedSidebar.tsx`, `NavUser.tsx`
   - Verify: `pnpm --dir app tsc --noEmit`
