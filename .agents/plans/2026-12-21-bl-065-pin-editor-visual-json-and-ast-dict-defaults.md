# Kế Hoạch Hạ Tầng: Pin Editor Dual-Mode (`Visual | JSON`) & AST Dict Literal Default (BL-065)

> **Trạng thái:** `Resolved` | **Ngày lập:** `2026-12-21` | **Hoàn tất:** `2026-12-25` | **Phạm vi:** Hạ tầng Tool (`app/`, `packages/script-analyzer/`, `api/lib/analyzers/`).

---

## 1. Bối Cảnh & Mục Tiêu
- Nhiều script nghiệp vụ (vd `classify_character_manifest.py`) cần khai báo **bảng Keyword Map mặc định** (vd `slot_layer_map: Dict[str, Any] = {...}`) để từng project có thể tùy chỉnh ngay trên Canvas mà không sửa code Python.
- Dev cần **Copy / Paste / chỉnh nhanh JSON** trực tiếp trên Pin Inspector thay vì bấm sửa từng dòng UI.

---

## 2. Phạm Vi (Scope)

### In-Scope
1. **AST Analyzer Default Literal Extraction:**
   - Parse tĩnh các tham số có giá trị mặc định là `dict` / `list` / scalar literal trong hàm `main(...)` (từ chối biểu thức gọi hàm / biến động).
   - Trả về đúng JSON object/array vào trường `defaultValue` của pin metadata khi ingest script lên Palette.
2. **Pin Input Editor Dual-Mode (`Visual | JSON`):**
   - Áp dụng cho các pin kiểu `Object` / `Map` / `Dict` / `Array` trong `app/src/features/pipelines/`.
   - Thêm toggle nhỏ **`Visual | JSON`**:
     - `Visual`: render form key–value / list trực quan.
     - `JSON`: textarea monospace có format JSON đẹp, nút **Copy / Paste / Reset to Default**, và **inline syntax validation** (không ghi đè form state nếu JSON lỗi).
3. **Tương thích ngược:**
   - Giữ nguyên định dạng lưu trữ `nodeConfig` / YAML hiện tại; các pin cũ không có `defaultValue` dict vẫn hoạt động bình thường.

### Out-of-Scope
- Không viết lại script nghiệp vụ `pipeline-scripts/` trong plan này (phần sử dụng `slot_layer_map` thuộc `BL-063`).
- Không thay đổi định dạng bundle runtime `run-bundle`.

---

## 3. Tiêu Chí Nghiệm Thu (Done)
- Script có `slot_layer_map: Dict[str, Any] = {...}` khi sync/ingest tự động đổ đúng `defaultValue` JSON vào pin trên Canvas.
- Toggle `Visual | JSON` chuyển qua lại mượt, giữ nguyên dữ liệu, báo lỗi đỏ rõ ràng khi JSON sai cú pháp.
- `pnpm tsc` và unit test Rust liên quan pass không lỗi.
