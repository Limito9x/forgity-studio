# Forgity Studio - Master Agent Instructions

---

## 1. Bản Đồ Phân Vùng Monorepo (Subproject Scoping)

> [!IMPORTANT]
> **Kiến trúc Hiện Hành (ADR-011 — Solo-First Desktop):** Kiến trúc **Studio Cloud Multi-Tenant**, **RabbitMQ**, và **gRPC Runner Daemon** đã được **ĐÓNG (Sunset)**. Toàn bộ thực thi chạy local qua Tauri + Sidecar `forgity-runner run-bundle`, và máy trạm tự định danh qua `POST /api/runners/check-in` (Device-First Quota). Không đề xuất hoặc code lại luồng Studio/RabbitMQ/gRPC trừ khi User yêu cầu mở lại.

Dự án được tách biệt rõ ràng thành **2 không gian độc lập**:

### A. Repo Hạ Tầng Tool Pipeline (`d:\FullStack\Automation\`)
- **`packages/proto/`**: Nguồn chân lý duy nhất (Single Source of Truth) cho các hợp đồng gRPC Protobuf (`agent.proto`, `execution_state.proto`).
- **`api/` (Backend Core)**: .NET 10 Modular Monolith, Vertical Slice Architecture (VSA), FastEndpoints, Wolverine, EF Core, PostgreSQL.
- **`app/` (Frontend & Desktop)**: Tauri v2 + React 19, Vite, Tailwind CSS, Shadcn (React Aria Components), TanStack Router/Query, Orval API Client.
- **`runner/` (Native Rust Runner Sidecar/Daemon)**: Rust Host (`forgity-runner`), Windows Job Object containment, Named Pipe IPC, zero-RAM S3 streaming, CLI cleaner.
- **`crates/` & `tools/`**: Các Rust crates dùng chung và công cụ hỗ trợ hạ tầng/đóng gói.

### B. Thư Mục Làm Việc Forgity Workspace (Tách Biệt Khỏi Hạ Tầng)
- **Đường dẫn làm việc hiện hành:** `D:\Games\Forgity Workspace\Local Daz To Unreal\`
  - **`pipeline-scripts/`**: Kho scripts nghiệp vụ DCC & Python phẳng theo Executor (`blender/`, `unreal/`, `ai/`, `presets/`, `tests/`), độc lập hoàn toàn với repo hạ tầng và Runner binary.
  - **`pipelines/`**: Các định nghĩa pipeline (`master/`, `components/`).
  - **`contracts.yaml` & `.forgity/`**: Hợp đồng tài sản và metadata workspace cục bộ (`workspace.db`, `workspace.json`).
- **Lưu ý bắt buộc:** Không tạo hoặc đặt `pipeline-scripts/` nghiệp vụ vào trong repo hạ tầng `d:\FullStack\Automation\`. Mọi thao tác trên scripts nghiệp vụ, pipeline YAML, và contracts đều thực hiện tại thư mục làm việc `D:\Games\Forgity Workspace\Local Daz To Unreal\`.

---

## 2. Quy Tắc & Điều Hướng Luật Theo Scope

**Bộ công cụ tìm kiếm bắt buộc (Search Tooling — đã cài sẵn trên máy):**

- `ast-grep` (0.51+) — tìm kiếm theo cấu trúc AST, ưu tiên khi dò/đổi pattern code:
  - `ast-grep run -p '<pattern>' -l <lang> <dir>` (ví dụ `-l rust`, `-l tsx`, `-l cs`)
  - `ast-grep run -p '<pattern>' -l <lang> -r '<rewrite>' <dir>` để thay thế hàng loạt
  - Thêm `--no-ignore` khi cần quét cả file bị `.gitignore`
  - Lưu ý: `sg` là alias deprecated — luôn dùng `ast-grep`
- `rg` (ripgrep 15.x, có PCRE2 + JIT) — tìm text/literal tốc độ cao: `rg -n "<text>" <dir> -g "*.ts"`
- Không dùng `grep` / `findstr` / `Select-String` để dò code khi `rg` hoặc `ast-grep` đáp ứng được; không dò mò khi chưa hỏi CodeGraph.

Trước khi bắt đầu bất kỳ tác vụ nào, hãy đọc và tuân thủ các quy tắc tương ứng:

1. **Toàn Cục (Toàn bộ workspace)**:
   👉 Đọc [rules/general.md](file:///d:/FullStack/Automation/.agents/rules/general.md)
   - _CodeGraph MCP Bắt buộc kèm `projectPath` (Top Priority), Quản lý Terminal, Lập Implementation Plan chi tiết & Review Gate từng Phase._

2. **Khi thao tác với Backend (`api/`)**:
   👉 Đọc [rules/backend.md](file:///d:/FullStack/Automation/.agents/rules/backend.md)
   - _VSA, FastEndpoints, Wolverine Handlers, Dùng CLI scaffold, Mapster, Public modifiers, Transaction attributes._

3. **Khi thao tác với Frontend (`app/`)**:
   👉 Đọc [rules/frontend.md](file:///d:/FullStack/Automation/.agents/rules/frontend.md)
   - _Sử dụng `pnpm`, Không sửa `src/gen`, React Aria Shadcn stack, Custom hooks bọc API, Temporal API, `pnpm tsc`._

4. **Khi thao tác với Runner (`runner/`) & Forgity Workspace Scripts (`D:\Games\Forgity Workspace\Local Daz To Unreal\pipeline-scripts\`)**:
   👉 Đọc [rules/runner.md](file:///d:/FullStack/Automation/.agents/rules/runner.md)
   - _Native Rust Runner, Windows Job Object containment, Named Pipe IPC, Single guest runner, Phẳng hóa scripts tại thư mục làm việc tách biệt, Dọn rác CLI._

---

## 3. TÀI LIỆU

> **QUYẾT ĐỊNH KIẾN TRÚC:** Xem tại docs/adr

> **HỆ THỐNG MODULAR WARDROBE (DAZ → Blender → UE 5.8):** Xem tại [docs/wardrobe-pipeline-notes.md](../docs/wardrobe-pipeline-notes.md)

> **PLAYBOOKS**: Xem tại .agents/playbooks; với Pipeline Canvas, custom nodes và Cloud Template data, đọc [pipeline-canvas-sync.md](./playbooks/pipeline-canvas-sync.md): `source` tách biệt với workspace capabilities; graph phẳng, không mang runner identity/transport URL; `ScopeContainer` chỉ là layout legacy; Component palette pins lấy từ snapshot Input/Output và parameters được tính vào ingest graph hash.

> **QUY TẮC LƯU TRỮ & TRA CỨU:**
>
> - Toàn bộ Kế hoạch kỹ thuật **BẮT BUỘC** lưu trữ tập trung tại `.agents/plans/`. Chỉ giữ lại các Active Plans và `BACKLOG.md` tại thư mục này.
> - Kế hoạch đã hoàn thành được di chuyển vào kho lưu trữ theo tháng: `.agents/plans/archive/YYYY-MM/`.
> - **Sổ bộ Tồn đọng & Định hướng (Backlog)**: [plans/BACKLOG.md](file:///d:/FullStack/Automation/.agents/plans/BACKLOG.md).
> - Danh mục toàn bộ 25+ kế hoạch lịch sử đã hoàn thành được lưu trữ tại [plans/README.md](file:///d:/FullStack/Automation/.agents/plans/README.md).
> - **Công cụ tự động hóa**: Sử dụng python .agents/scripts/backlog.py [check|archive|new|list] để kiểm tra toàn vẹn, lưu trữ kế hoạch đã xong vào rchive/YYYY-MM/ và đồng bộ chỉ mục tự động.

> - **Không lập danh sách chỉ mục kế hoạch tại AGENTS.md**: Tra cứu trực tiếp tại [plans/BACKLOG.md](file:///d:/FullStack/Automation/.agents/plans/BACKLOG.md) và [plans/README.md](file:///d:/FullStack/Automation/.agents/plans/README.md).
