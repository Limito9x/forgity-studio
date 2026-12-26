# BL-061: Tự Động Hóa dForce `.duf` → Chaos Cloth Dataflow & Hybrid PhysicsAsset

> **Trạng thái:** In Progress  
> **Tiền đề:** Đã hoàn thành dọn code thử nghiệm cũ, tách `import_character.py` / `import_wardrobe.py`, và kiểm chứng `CA_Dress` / `CA_MandyDress` (`~1.1–1.7 ms`) với `SKM_Roxy_AutoCloth_PA`.

---

## 1. Mục Tiêu

1. **Loại bỏ chỉnh tay thông số vải từng bộ đồ trong Dataflow:** Đọc trực tiếp thông số `dynamic_simulation` (`DZ__SPS_*`) từ file `.duf` gốc và bơm thẳng vào `FCollectionPropertyMutableFacade` qua C++ node có 6 pin `float`.
2. **Tổng quát hóa bản đồ `MaxDistance` (không cắt cứng theo xương `spine1`):** Dựa vào quy tắc dForce (`Contraction <= 0.92` / `Friction >= 0.8` / `Dynamics Strength <= 0.85`) để xác định vùng neo `0.0`, kết hợp loang **Dijkstra Geodesic** tăng dần `0.0 → 1.0` tới mép tự do.
3. **Nâng cấp `AutoFitClothPhysicsAsset` lên dạng Lai (Hybrid) + Tự kiểm định:** `FKConvexElem` (`~16 verts`) cho `pelvis` / `spine1..3` (bụng phẳng, ôm mông) + `FKTaperedCapsuleElem` cho đùi/chân/tay (trượt mượt) + tắt tự va chạm nội bộ + log kiểm tra đỉnh lồi.
4. **Khép kín tự động hóa Pipeline (`prepare_wardrobe` → `export_sim_cloth_fbx` → `import_wardrobe` → `AC_Wardrobe`):** Nhận diện món đồ cần sim dựa trên **dForce** (chưa tự phân loại `tight`/`loose`), gom mảng `cloth_targets`, tự tạo `CA_*` khi import và gắn `ChaosClothComponent` lúc runtime.

---

## 2. Tiến Độ & Các Phase Thực Hiện

### Phase 1: Blender — Đọc `.duf` & Nâng cấp `export_sim_cloth_fbx.py` ✅ DONE
- [x] Tạo [dforce_duf_parser.py](file:///d:/FullStack/Automation/pipeline-scripts/blender/dforce_duf_parser.py) đọc `.duf` (JSON/gzip), trích xuất `DZ__SPS_*`, tự phân loại `is_anchor` và chuẩn hóa `chaos_cloth_params`.
- [x] Nâng cấp [export_sim_cloth_fbx.py](file:///d:/FullStack/Automation/pipeline-scripts/blender/export_sim_cloth_fbx.py):
  - Tính `MaxDistance` động bằng **Dijkstra Geodesic** từ vùng neo dForce (`0.0 → 1.0`).
  - Bật `Delimit: SEAM` khi `Decimate (COLLAPSE)`.
  - Xuất kèm file sidecar `<TenDo>_sim.cloth.meta.json`.
  - Hỗ trợ chạy trực tiếp trong Blender Text Editor (`DUF_PATH`).
- [x] Kiểm chứng trên `Mandy_Outfit2.duf` (`Belt/Straps/Top = Anchor`, `Skirt = Dynamic`, `AreaDensity = 0.18`).

### Phase 2a: UE 5.8 C++ (`ForgityWardrobe`) — Bơm Thông Số Simulation ✅ DONE
- [x] Thêm node `FForgityClothSimConfigNode` (**`Forgity dForce Sim Config`**) trong `ForgityClothDataflowNode.h/.cpp` và đăng ký tại `ForgityWardrobeModule.cpp`.
- [x] Expose 6 pin `float` (`AreaDensity`, `StretchStiffness`, `BendStiffness`, `FrictionCoefficient`, `DampingCoefficient`, `MaxDistanceScale`) ghi trực tiếp vào `FCollectionPropertyMutableFacade` (cắm ngay trước `ClothAssetTerminal`).
- [x] Build `GameAnimationSampleEditor Win64 Development` thành công (`Result: Succeeded`).

---

## 3. Bước Kế Tiếp (Theo Thứ Tự Ưu Tiên)

### Ưu Tiên 1 — Phase 2b: Hybrid PhysicsAsset (`ForgityPhysicsAssetBuilder.cpp`) ⏳ NEXT
- [ ] Chuyển `pelvis` và `spine1..3` sang `FKConvexElem` (giới hạn `~16 verts` để nhẹ CPU và bề mặt phẳng, không răng cưa).
- [ ] Giữ `FKTaperedCapsuleElem` cho đùi/chân/tay để váy trượt mượt khi chạy/ngồi.
- [ ] Đảm bảo tắt tự va chạm nội bộ giữa các body (`Disable Collisions`) và thêm log kiểm định khoảng cách lồi ra ngoài da.
- [ ] Build & kiểm chứng va chạm trong UE 5.8 với animation chạy/ngồi.

### Ưu Tiên 2 — Phase 3: Tự Động Hóa Pipeline (`prepare_wardrobe` → `import_wardrobe` → `AC_Wardrobe`) ⏳ PENDING
- [ ] **`prepare_wardrobe`:** Quét danh sách quần áo dựa trên **dForce** (có `DZ__SPS_*` hoặc `dForce Influence`) để tạo mảng `cloth_targets` (chưa tự phân loại `tight`/`loose`).
- [ ] **Pipeline Export:** Chạy `export_sim_cloth_fbx.py` chỉ trên mảng `cloth_targets` → xuất `<TenDo>_sim.fbx` + `<TenDo>_sim.cloth.meta.json` song song với RenderMesh FBX.
- [ ] **Template Dataflow:** Tách `EmbeddedDataflow` thành asset dùng chung `DF_ForgityDataCloth_Loose` có sẵn 6 biến `float` nối vào `Forgity dForce Sim Config`.
- [ ] **`import_wardrobe.py` & `PDA_WardrobeItem`:**
  - Thêm trường `ClothAsset` (`UChaosClothAsset*`) vào `PDA_WardrobeItem`.
  - Khi import item có cặp `_sim.fbx` + `.cloth.meta.json`: tự duplicate/tạo `CA_<TenDo>` trỏ `DF_ForgityDataCloth_Loose`, điền `Variable Overrides` (`SimMesh`, `RenderMesh`, `CharacterPhysicsAsset` + 6 số từ `.cloth.meta.json`), và gán vào `PDA_WardrobeItem.ClothAsset`.
- [ ] **`AC_Wardrobe` (Runtime):** Nếu `PDA_WardrobeItem` có `ClothAsset` → spawn `ChaosClothComponent` (`Use Attached Parent as Pose Component = true`); ngược lại giữ `SkeletalMeshComponent` thường (`0 ms`).
