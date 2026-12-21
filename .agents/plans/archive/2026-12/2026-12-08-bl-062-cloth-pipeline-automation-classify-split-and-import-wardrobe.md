# BL-062: Tự Động Hóa Pipeline Chaos Cloth — Prepare → Export Sim → Classify (2 Output) → Import Character → Import Wardrobe

> **Trạng thái:** Proposed  
> **Tiền đề (từ BL-061):** Phase 1 (`dforce_duf_parser.py`, `export_sim_cloth_fbx.py` Geodesic `MaxDistance` + `.cloth.meta.json`), Phase 2a (`FForgityClothSimConfigNode`, 6 pin `float`) và Phase 2b (Hybrid PhysicsAsset trong `ForgityPhysicsAssetBuilder.cpp`) đã build xanh. **Chưa kiểm chứng trực quan Hybrid PA trong UE** (xem Phase 0).

---

## 1. Mục Tiêu

Khép kín luồng tự động, không thao tác tay:

```text
[Blender: nhánh Body]   ─┐
[Blender: nhánh Clothes] ┤→ prepare_wardrobe → (cloth_targets) → export_sim_cloth_fbx
                         ┘                                         │
                                  gom cụm FBX (render + sim + .cloth.meta.json)
                                                 ▼
                                     classify_character_manifest
                                      ├─ Output 1: character_manifest ─► import_character.py   (chạy trước)
                                      └─ Output 2: wardrobe_manifest  ─► import_wardrobe.py    (chạy sau)
                                                                            └ tạo CA_*, gán PDA_WardrobeItem.ClothAsset
```

**Nguyên tắc chốt:**
- Nhận diện đồ cần sim **chỉ dựa trên dForce** (có `DZ__SPS_*` trong `.duf` hoặc có vertex group `dForce Influence`). **Chưa** tự phân loại `tight`/`loose`.
- Tách nhánh Body / Clothes **ở khâu Blender**, nhưng **gom cụm FBX lại** trước khi truyền vào Unreal.
- `classify` luôn xuất **2 output riêng**; chạy tuần tự **Character → Wardrobe**.
- UE **không đọc lại `.duf`** — chỉ dựa vào `<TenDo>_sim.fbx` + `<TenDo>_sim.cloth.meta.json`.

---

## 2. Phạm Vi (Scope)

**In-scope:** `prepare_wardrobe.py`, `export_sim_cloth_fbx.py` (gọi theo mảng), `classify_character_manifest.py` (tách 2 output + trường cloth), `import_character.py` (xuất `physics_asset_path`), `import_wardrobe.py`, `PDA_WardrobeItem.ClothAsset`, `DF_ForgityDataCloth_Loose` (template dùng chung), `AC_Wardrobe`.

**Out-of-scope:** Tự phát hiện `tight`/`loose` bằng hình học; `2D Pattern + Remesh` (chỉ ghi nhận cho đồ Marvelous Designer); Runtime Python (Python chỉ chạy trong Editor); sửa `src/gen`.

---

## 3. Các Phase

### Phase 0 — Kiểm chứng Hybrid PA & Sim Config (không code, ~1 buổi)
- [ ] Trong UE: chạy `unreal.ForgityMeshSolver.auto_fit_cloth_physics_asset` trên body Mandy; xem log `[ForgityAutoPhysics] ConvexHull ...` và dáng collider ở `pelvis`/`spine`.
- [ ] Test với anim chạy / ngồi / cúi trên `CA_MandyDress`: kiểm tra xuyên da (đặc biệt ở háng/mông) và jitter.
- [ ] Mở `CA_MandyDress` → bấm **Extract and Reference Dataflow...** → thành `DF_ForgityDataCloth_Loose`; thêm 6 biến `float` nối vào node `Forgity dForce Sim Config` (đặt **sau cùng**, ngay trước `ClothAssetTerminal`); xác nhận đổi số trong Variable Overrides làm vải đổi hành vi.
- **Cổng duyệt:** nếu Convex bị xuyên/rung → chỉnh `ExtraShrinkCm`/`MaxHullVerts` trước khi sang Phase 1.

### Phase 1 — Blender: `prepare_wardrobe` & Export Sim theo mảng `cloth_targets`
- [ ] `prepare_wardrobe.py`: thêm bước phát hiện dForce cho từng item → gắn `needs_cloth_asset` + `duf_path` (nếu có); gom `cloth_targets`.
- [ ] Chạy `export_sim_cloth_fbx.py` **chỉ trên `cloth_targets`** (truyền `duf_path`); đồ không có dForce giữ nguyên, không đụng.
- [ ] Ghi vào sidecar/manifest export cho mỗi item: `render_fbx`, `sim_fbx`, `cloth_meta_json`, `needs_cloth_asset`.
- [ ] Gom cụm FBX (Body + Clothes + Sim) vào output chung để truyền sang `classify`.

### Phase 2 — `classify_character_manifest.py`: 2 output
- [ ] `normalize_export_manifest` / `_load_sidecar_for_fbx`: đọc thêm `needs_cloth_asset`, `sim_fbx`, `cloth_meta_json` từ sidecar (đi xuyên qua, **AI không phải đoán**).
- [ ] `validate_and_assemble` / `main`: xuất **2 output pin riêng**:
  - `character_manifest`: Body/Head/Eyes/Eyelashes/Mouth + skeleton (không chứa đồ).
  - `wardrobe_manifest`: `items[]` với `item_id`, `slot`, `render_fbx`, và (nếu cloth) `sim_fbx` + `cloth_meta_json`.
- [ ] Giữ tương thích: nếu không có trường cloth → hành vi cũ (`ClothAsset = None`).
- [ ] Cập nhật metadata pin của script để Canvas palette hiển thị đúng 2 output.

### Phase 3 — Unreal: `import_character.py` → `import_wardrobe.py`
- [ ] `import_character.py`: trả/ghi `physics_asset_path` (`SKM_<Ten>_AutoCloth_PA`, bản Hybrid) ra output để nối sang wardrobe.
- [ ] `PDA_WardrobeItem`: thêm trường `ClothAsset` (`UChaosClothAsset*`, mặc định `None`).
- [ ] `import_wardrobe.py`: với item có `sim_fbx` + `cloth_meta_json`:
  1. Import `sim_fbx` (SimMesh) + render mesh.
  2. Tạo `CA_<TenDo>` tham chiếu `DF_ForgityDataCloth_Loose`.
  3. Điền Variable Overrides: `SimMesh`, `RenderMesh`, `CharacterPhysicsAsset` + 6 số từ `.cloth.meta.json`.
  4. Gán `PDA_WardrobeItem.ClothAsset = CA_<TenDo>`.
  Item không có cặp file sim → import `SkeletalMesh` thường.
- [ ] Lưu ý Editor Python: nếu API Dataflow Variable Overrides không expose qua Python → thêm hàm C++ `UFUNCTION` helper trong `ForgityWardrobe` (rủi ro đã biết, xem mục 5).

### Phase 4 — Runtime `AC_Wardrobe`
- [ ] Có `ClothAsset` → spawn `ChaosClothComponent` (`Use Attached Parent as Pose Component = true`); không có → `SkeletalMeshComponent` thường.
- [ ] Test end-to-end trên Mandy (`Mandy_Outfit2`: Belt/Straps/Top anchor, Skirt dynamic) và Roxy (`Roxy_Outfit2`).

---

## 4. Quyết Định Mở (cần bạn chốt)

| # | Vấn đề | Option A | Option B | Khuyến nghị |
|---|---|---|---|---|
| 1 | Nguồn `duf_path` cho export | Truyền qua manifest/sidecar của outfit | Script tự dò DAZ Library | **A** — xác định, không phụ thuộc cấu trúc thư mục DAZ |
| 2 | Cách `classify` nhận cờ cloth | Đi xuyên từ sidecar (không qua AI) | Để AI suy luận | **A** — dForce là dữ kiện cứng, tránh AI đoán sai |
| 3 | Vị trí script `classify` 2 output | Giữ 1 script, 2 output pin | Tách 2 script | **A** — ít trùng lặp logic, Canvas vẫn kéo 2 dây rõ ràng |
| 4 | Tạo `CA_*` trong UE | Python Editor trực tiếp | C++ helper `UFUNCTION` | **Thử Python trước**, C++ nếu API không expose |

---

## 5. Rủi Ro

- Dataflow **Variable Overrides** có thể không set được qua Python → cần C++ helper.
- Hybrid Convex chọn đỉnh bằng subsample (không phải hull thật) → có thể xuyên nhẹ; cần Phase 0 kiểm chứng.
- Geodesic `MaxDistance` phụ thuộc khớp tên material ↔ `DZ__SPS_*`; cần fallback khi tên không khớp.
- Đổi shape output của `classify` có thể ảnh hưởng graph Canvas/template đã lưu → giữ tương thích ngược.

---

## 6. Tiêu Chí Hoàn Thành

- Chạy 1 lần pipeline trên `Mandy_Outfit2` ra đúng: `character_manifest` (Body) + `wardrobe_manifest` (dress có `ClothAsset`).
- `CA_<TenDo>` tự tạo, vải sim ổn định (~1–2 ms), đổi 6 thông số trong Variable Overrides có tác dụng.
- Đồ không có dForce (giày, phụ kiện) đi đường Bone Skinning thuần, không sinh `CA_*`.
