# Kế Hoạch Triển Khai — BL-064: Shared Python Helper & Presets Bundling cho Cloud Templates

- **Backlog ID:** BL-064
- **Ngày lập:** 2026-12-25
- **Phương án đã duyệt:** `1A + 2A + 3A` (Hybrid In-Memory `sys.meta_path` cho `.py` Helpers + Ephemeral Temp Dir cho Presets; Static Rust Scanner đệ quy trong `template_manifest.rs`; đi chung bảng `PipelineScripts` không cần migrate DB).

---

## 1. Bảng Đối Chiếu Trước & Sau

| Hạng mục | TRƯỚC | SAU |
| :--- | :--- | :--- |
| **Scan Manifest** (`crates/forgity-core/src/template_manifest.rs`) | Chỉ lấy script gắn node trên Canvas; bỏ sót `_ue_import_common.py`, `_dforce_duf_parser.py` và `presets/*.json`. | Quét đệ quy local Python imports (`.py` trong `pipeline-scripts/`) và tham chiếu `presets/...`; thêm `ManifestScript` với `executor: "helper"` / `"preset"`, giữ nguyên relative path làm `key`. |
| **Template Packaging UI** (`TemplateContainerBuilder.tsx`) | Chỉ gửi `scriptArtifactIds` của danh sách script node hiển thị trên UI. | Hiển thị badge `Helper`/`Preset` và gửi đủ toàn bộ `scriptArtifactIds` (entry + helper + preset) vào `CreateTemplateContainer`. |
| **Backend Acquire** (`AcquireComponentScripts.cs`) | Chỉ trả về `Scripts` khớp đúng `req.ScriptHashes`. | Tự động trả kèm mọi script thuộc Template có `Executor` là `"helper"` hoặc `"preset"` (trừ `AlreadyCachedHashes`), không tính thêm quota. |
| **Runner Runtime** (`bundle.rs`, `contracts.rs`, `component_orchestrator.rs`, `dispatcher.rs`, `stage_runner_guest.py`) | `exec()` từng script đơn lẻ với `__file__ = "<cloud:...>"`, không có helper loader & preset sandbox. | Cache in-RAM `ram_helpers` & `ram_presets`; `StageDispatcher` materialize presets ra `temp/{stage_id}/sandbox/` rồi dọn sau stage; `stage_runner_guest.py` cài `ForgityInMemoryFinder` vào `sys.meta_path` (dọn sạch trong `finally` để an toàn Warm Resident DCC) và giả lập `__file__` trỏ đúng cấp thư mục. |
| **Script Disk Cache** (`runner/src/storage/cache.rs`) | Lưu phẳng `cache/scripts/{sha256}.py` mất tên module gốc. | Bổ sung `save_script_named` / `find_cached_script_named` lưu theo `cache/scripts/{sha256}/{filename}.py`, fallback `{sha256}.py`. |

---

## 2. Phân Chia 4 Phase

1. **Phase 1 — Rust Core Static Scanner & Named Script Cache:**
   - `crates/forgity-core/src/template_manifest.rs` (quét đệ quy helper imports + presets, unit tests)
   - `runner/src/storage/cache.rs` (`save_script_named`, `find_cached_script_named`, unit tests)
2. **Phase 2 — Backend Cloud Acquire & Frontend Packaging Wiring:**
   - `api/src/Modules/Pipeline/Automation.Pipeline/Features/Templates/AcquireComponentScripts.cs`
   - `app/src/features/system/components/templates/TemplateContainerBuilder.tsx`
3. **Phase 3 — Runner Runtime Support (`runner/src/core/` + `stage_runner_guest.py`):**
   - `runner/src/core/traits.rs`, `bundle.rs`, `contracts.rs`, `component_orchestrator.rs`, `dispatcher.rs`
   - `runner/scripts/stage_runner_guest.py` + pytest mới `runner/scripts/tests/test_stage_runner_in_memory_helpers_and_presets.py`
4. **Phase 4 — Workspace Script Cleanup, Docs & End-to-End Verification:**
   - `D:\Games\Forgity Workspace\Local Daz To Unreal\pipeline-scripts\blender\prepare_wardrobe.py` (đổi `spec_from_file_location` → `import export_assets as _ea`)
   - `.agents/rules/runner.md`, `.agents/plans/BACKLOG.md`
   - Chạy toàn bộ test suite (`cargo test`, `pytest`, `dotnet build`, `pnpm tsc`).
