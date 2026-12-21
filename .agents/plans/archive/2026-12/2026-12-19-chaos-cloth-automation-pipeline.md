# Plan: Tự Động Hóa Pipeline Chaos Cloth (DAZ → Blender → UE 5.8)

> **Ngày tạo:** 2026-12-19  
> **Phạm vi:** Forgity Workspace (`D:\Games\Forgity Workspace\Local Daz To Unreal\pipeline-scripts\`) + Project UE 5.8 (`D:\Games\UnrealEngine\Projects\DazComparison\`)  
> **Trạng thái:** C1–C3 Hoàn thành (Phương án B — đã verify `UnrealEditor Win64 Development` & Python `py_compile`)

---

## 1. Kiểm kê hiện trạng xuyên tầng (Cross-Layer Scope Audit)

| Tầng | Đã có sẵn | Còn thiếu (điểm nghẽn hiện tại) |
| :--- | :--- | :--- |
| **Blender — Phân tích dForce** | [dforce_duf_parser.py](file:///d:/Games/Forgity%20Workspace/Local%20Daz%20To%20Unreal/pipeline-scripts/blender/dforce_duf_parser.py) đã đọc `DZ__SPS_*`, tự phân loại `is_anchor_surface` (`MaxDistance=0`) và tính sẵn `chaos_cloth_params` (`AreaDensity`, `StretchStiffness`, `BendStiffness`, `Friction`, `Damping`, `MaxDistanceScale`). | Chưa được gọi trong `prepare_wardrobe.py` / `export_assets.py` để xuất `chaos_cloth_params` ra `meta.json` hay đổ vào Vertex Color. |
| **Blender — Mesh & UV** | [export_assets.py](file:///d:/Games/Forgity%20Workspace/Local%20Daz%20To%20Unreal/pipeline-scripts/blender/export_assets.py) đã tự gán `recommended_render_type = "ChaosCloth"` cho đồ dForce / váy / áo choàng. | 1) Chưa tạo **`UV1` (`UV_ClothPattern`)** giữ đúng tỉ lệ mét thật (Texel Density đồng nhất) cho node `Remesh` của UE5.<br>2) Chưa tự động tô **Vertex Color kênh `R` (`MaxDistance`)** (từ dForce anchor surface hoặc fallback gradient theo vùng cạp váy/vai).<br>3) Chưa đảm bảo `export_scene.fbx` bật xuất Vertex Color (`colors_type='LINEAR'`). |
| **Unreal — Import & Dataflow** | Đã có `DF_Base` dùng `SkeletalMeshImport` → `ForgityVertexColorToWeightMap` → `Remesh` → `ForgityClothSimConfig` → `ClothAssetTerminal`. | 1) `_ue_import_common.py` chưa đảm bảo `vertex_color_import_option = REPLACE` cho mesh cloth.<br>2) Chưa tự động tạo `CA_{OutfitName}` (`UChaosClothAsset`), gán `DF_Base`, đổ `Variable Overrides` (`RenderMesh`, `CharacterPhysicsAsset`, 6 thông số `chaos_cloth_params`) và Evaluate.<br>3) `DF_Base` hiện đang gọi 2 Dataflow Node của plugin cũ `ForgityWardrobe` (`ForgityClothDataflowNode.cpp`). |
| **Unreal — Runtime (`ForgityCharacter`)** | `FForgityDynamicClothPayload` + `CommitAssemblyResult` đã hỗ trợ spawn `UChaosClothComponent` + gọi `AddCollisionSource(TargetComponent, MasterPhysicsAsset)` + fallback `RigidFallbackMesh` cho NPC. | Đã hoàn chỉnh (không cần sửa lõi runtime!). |

---

## 2. Ranh giới Phạm vi (In-Scope / Out-of-Scope)

- **In-Scope:**
  - Tự động sinh **`UV1` (`UV_ClothPattern`)** chuẩn tỉ lệ mét thật trong Blender cho các món `ChaosCloth` (không đụng `UV0` dùng cho texture, và không xung đột với `UV1.x` `PageID` của V2 vì `ChaosCloth` là component rời, không merge).
  - Tự động tô **Vertex Color kênh `R` (`MaxDistance`)** trong Blender: ưu tiên dữ liệu `dForce` từ `.duf` (`is_anchor_surface` + smooth transition theo khoảng cách cạnh/Z), fallback hình học (ghim cạp váy/đầm ở top band; ghim vai/cổ cho áo khoác/áo choàng).
  - Truyền `chaos_cloth_params` vào `meta.json` → Unreal Python tự tạo `CA_{OutfitName}`, gán `DF_Base`, set `Variable Overrides` (`RenderMesh`, `CharacterPhysicsAsset = PA_{Char}_Master`, 6 thông số sim) và lưu `.uasset`.
  - *(Tùy chọn theo Phương án B)* Port 2 Dataflow Node (`ForgityVertexColorToWeightMap` & `ForgityClothSimConfig`) sang `ForgityCharacter` để cắt hẳn phụ thuộc vào `ForgityWardrobe` cũ.
- **Out-of-Scope:**
  - Không sửa `Plugins/ForgityWardrobe/`.
  - Không tự động sửa cấu trúc đồ thị `DF_Base.uasset` bằng binary hack (chỉ hướng dẫn đổi đúng 1 thiết lập `UVChannel = 1` trên `SkeletalMeshImport` trong `DF_Base` bằng GUI).
  - Không làm V2 (`UTexture2DArray` + `PageID`) trong plan này.

---

## 3. Quyết định thiết kế cần User chọn trước khi thực thi

| Phương án | Mô tả | Ưu điểm | Nhược điểm |
| :--- | :--- | :--- | :--- |
| **Phương án A** *(Chỉ Python Pipeline)* | Giữ nguyên `DF_Base` dùng 2 Dataflow Node đang có của `ForgityWardrobe`. Chỉ viết tự động hóa ở Blender (`UV_ClothPattern` + Vertex Color + `chaos_cloth_params`) và Unreal Python (tự tạo `CA_*` + gán `Variable Overrides`). | Không cần build C++ hay sửa lại node trong `DF_Base`; triển khai cực nhanh. | Vẫn còn phụ thuộc vào plugin cũ `ForgityWardrobe` (chưa xóa được `ForgityWardrobe` khỏi project). |
| **Phương án B** *(Khuyến nghị — Độc lập hoàn toàn)* | Làm toàn bộ **Phương án A** + port sạch 2 Dataflow Node (`ForgityCharacterVertexColorToWeightMap` & `ForgityCharacterClothSimConfig`, tối ưu dùng `TDynamicMeshAABBTree` / spatial grid thay cho vòng lặp $O(N \times M)$) vào plugin `ForgityCharacter`. | Cắt hoàn toàn phụ thuộc `ForgityWardrobe`; sẵn sàng gỡ bỏ `ForgityWardrobe` sau này; evaluate nhanh hơn trên mesh dày. | Cần mở `DF_Base` thay 2 node cũ sang 2 node mới (mất ~30 giây) và build lại `ForgityCharacter`. |

---

## 4. Lộ trình phân Phase

### Phase C1 — Blender: `UV_ClothPattern` (`UV1`) + Auto Vertex Color (`MaxDistance`) + `chaos_cloth_params`
- **File sửa:**
  1. [prepare_wardrobe.py](file:///d:/Games/Forgity%20Workspace/Local%20Daz%20To%20Unreal/pipeline-scripts/blender/prepare_wardrobe.py):
     - Thêm `_build_cloth_pattern_uv1(obj)`: sao chép UV gốc (trước khi `pack_islands` làm méo tỉ lệ) vào `UV_ClothPattern` (`UV1`), chạy `uv.average_islands_scale()` và pack **không xoay / không phóng méo tỉ lệ từng mảnh** (tỉ lệ mét thật đồng nhất cho `Remesh`). Giữ nguyên `UV_ClothPattern` khi dọn UV ở bước bake 1-slot!
     - Thêm `_paint_cloth_max_distance_vertex_color(obj, item, duf_path)`:
       - Tạo color attribute `Col` (`BYTE_COLOR`, domain `CORNER` / `POINT`).
       - Nếu `.duf` có `DZ__SPS_*` (gọi `dforce_duf_parser.parse_dforce_duf`): mặt thuộc `is_anchor=True` → `R = 0.0`; mặt dynamic → tính khoảng cách từ tập đỉnh anchor (BFS / geodesic hoặc `ΔZ`) để tạo dải chuyển mượt (ramp ~5 cm) từ `0.0 → 1.0`, tránh gãy đột ngột ở đường may!
       - Nếu không có dForce map (fallback theo `role`):
         - `Skirt` / `Dress`: ghim `R = 0.0` ở dải trên cùng (`top 4 cm` hoặc đỉnh skin vào `pelvis`/`spine1` phía trên), gradient mượt `0.0 → 1.0` xuống gấu váy.
         - `Coat` / `Cape` / `Top`: ghim `R = 0.0` ở vùng vai/cổ (`shoulder`/`spine4`), gradient mượt xuống vạt.
  2. [export_assets.py](file:///d:/Games/Forgity%20Workspace/Local%20Daz%20To%20Unreal/pipeline-scripts/blender/export_assets.py):
     - Với outfit có `recommended_render_type == "ChaosCloth"`: đảm bảo gọi `_build_cloth_pattern_uv1` + `_paint_cloth_max_distance_vertex_color`, bật `colors_type="LINEAR"` khi `export_scene.fbx`, và ghi `chaos_cloth_params` vào `meta.json`.
- **Nghiệm thu C1:** `py_compile` pass; export thử `SKM_Mandy_GNDLNOSkirt` có đủ 2 kênh UV (`UVMap` ở UV0, `UV_ClothPattern` ở UV1) và Vertex Color `R` chuyển mượt từ `0` (cạp váy) → `1` (gấu váy).

### Phase C2 — Unreal Python: Tự động tạo `CA_{OutfitName}` & nạp `Variable Overrides`
- **File sửa:**
  1. [_ue_import_common.py](file:///d:/Games/Forgity%20Workspace/Local%20Daz%20To%20Unreal/pipeline-scripts/unreal/_ue_import_common.py):
     - Đảm bảo FBX import set `vertex_color_import_option = REPLACE` (để UE5 đọc `ColorVertexBuffer` từ FBX).
  2. [import_wardrobe.py](file:///d:/Games/Forgity%20Workspace/Local%20Daz%20To%20Unreal/pipeline-scripts/unreal/import_wardrobe.py) *(hoặc module helper `import_chaos_cloth.py`)*:
     - Sau khi import `SKM_*` xong, với mỗi item có `recommended_render_type == "ChaosCloth"` (hoặc `has_dforce == True`):
       - Tạo/load `CA_{OutfitName}` (`UChaosClothAsset`) cùng thư mục `Outfits/`.
       - Gán `DataflowAsset = DF_Base` (đọc từ `contracts` hoặc fallback `/Game/Forgity/Systems/Wardrobe/Schemas/DF_Base`).
       - Đổ `Variable Overrides`: `RenderMesh = SKM_*`, `CharacterPhysicsAsset = PA_{Char}_Master`, cùng 6 thông số `AreaDensity`, `StretchStiffness`, `BendStiffness`, `FrictionCoefficient`, `DampingCoefficient`, `MaxDistanceScale` từ `chaos_cloth_params`.
       - Gọi `DataflowBlueprintLibrary.evaluate_dataflow` (khi chạy có RHI; tự skip an toàn khi headless `-nullrhi` kèm log rõ), rồi save `CA_*`.
       - Nếu `PDA_WardrobeItem` có field `ClothAsset` (`Soft Object Reference` tới `UChaosClothAsset`), tự điền `CA_*` vào luôn để `ToModularItemSpec()` sinh `FForgityDynamicClothPayload`!
- **Nghiệm thu C2:** `py_compile` pass; mở `CA_Mandy_GNDLNOSkirt` trong UE Editor thấy sẵn `Variable Overrides` đầy đủ, bấm Play mô phỏng váy bám cạp và va chạm mượt với `PA_Mandy_Master`.

### Phase C3 *(Chỉ chạy nếu User chọn Phương án B)* — Port 2 Dataflow Node vào `ForgityCharacter`
- Port `FForgityCharacterVertexColorToWeightMapNode` & `FForgityCharacterClothSimConfigNode` sang `Plugins/ForgityCharacter/Source/ForgityCharacterEditor/` (hoặc module Runtime/Dataflow).
- Build pass `UnrealEditor` + `RunUAT BuildPlugin`.

---

## 5. Ranh giới đỏ & Lưu ý kỹ thuật
- **Tỉ lệ `UV_ClothPattern`:** Trong Blender, trước khi gọi `bpy.ops.uv.pack_islands`, **bắt buộc** giữ nguyên diện tích thật (`scale=False` hoặc dùng `average_islands_scale` rồi chia đều theo 1 hằng số `global_scale_cm_per_uv` duy nhất cho mọi island) để 2D pattern không bị phóng đại mảnh nhỏ.
- **Lưu ý trên `DF_Base`:** Trong node `SkeletalMeshImport` của `DF_Base`, nhớ đặt **`UVChannel = 1`** (để đọc `UV_ClothPattern`) và nối `GetVariable(CharacterPhysicsAsset)` vào `SetPhysicsAsset` trước `ClothAssetTerminal`.
