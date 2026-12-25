# BL-068 — Bake Assembled Character thành Persistent SkeletalMesh (.uasset)

- **Mã Backlog:** `BL-068`
- **Ngày lập:** `2026-12-24`
- **Trạng thái:** `Pending`
- **Phạm vi:** `ForgityCharacterEditor` (UE 5.8 C++ Plugin) + `SForgityCharacterDebugger` + tùy chọn gọi từ Python pipeline

---

## 1. Bối Cảnh & Mục Tiêu

Kiến trúc lắp ráp modular của `ForgityCharacter` tách rời `Head`, `Body` và từng món trang phục (`DA_*`) rồi gộp động thành `USkeletalMesh` dạng `RF_Transient` trong RAM lúc runtime (`FForgitySkeletalMeshMergeBuilder::CommitMergedMesh`).

Điều này rất mạnh ở runtime (đổi đồ tức thì), nhưng gây bất tiện ở **khâu Editor** khi cần một `USkeletalMesh` hoàn chỉnh để:
- Làm **Preview Mesh** cho **IK Retargeter**, **Control Rig**, **AnimBP**, **PhysicsAsset Editor**, **Sequencer** (nhìn thấy nhân vật trọn vẹn cả đầu + thân + đồ đã cull sạch xuyên da).
- Chạy **Auto-LOD** của Unreal Engine.
- Dùng làm **NPC / Crowd tĩnh** nhẹ (1 SkeletalMesh duy nhất, không cần chạy Assembler lúc runtime).

---

## 2. Giới Hạn Phạm Vi (In-Scope / Out-of-Scope)

### In-Scope
- Bake toàn bộ các phần tử hợp lệ trong một công thức lắp ráp (`FForgityCharacterAssemblyRecipe` / `UForgityOutfitPresetDataAsset`) thành **1 `.uasset` `USkeletalMesh` vĩnh viễn** trong Content Browser:
  - Gồm `Body`, `Head` (tùy chọn `bIncludeUnmergedBaseParts = true` để gộp luôn cả `Head` vào 1 mesh duy nhất), và toàn bộ quần áo/giày dép dùng `FForgityMergeableMeshPayload` (hoặc `RigidFallbackMesh` nếu có).
  - Áp dụng đầy đủ `FForgityLayerSolver` (cull mặt da bị che, relief push) và **RefPose Rebind** (giày cao gót không bị gập cổ chân).
  - Bảo toàn đầy đủ: `Skeleton`, `PhysicsAsset`, `Materials`, `RefSkeleton`, `ImportedBounds`, và **52 ARKit Morph Targets**.
- Xây dựng dữ liệu bằng `FMeshDescription` (`FSkeletalMeshAttributes` + `CommitMeshDescription(0)` + `Build()`) để `.uasset` tương thích 100% với DDC, Packaging, Skeletal Mesh Editor và Auto-LOD.
- Cung cấp 2 điểm kích hoạt:
  1. **Nút `Bake SKM`** ngay trên toolbar của `SForgityCharacterDebugger` (xuất trạng thái nhân vật + outfit đang preview ra `.uasset`).
  2. **Hàm C++ `BlueprintCallable` / Python** trong `UForgityDataAssetEditorLibrary`:
     `BakeOutfitPresetToSkeletalMesh(OutfitPresetDA, DestPackagePath, bIncludeUnmergedBaseParts, bAutoSave, OutError)`.

### Out-of-Scope
- Không bake **Chaos Cloth (`UChaosClothAsset`)** và **Hair Groom (`UGroomAsset`)** vào chung `USkeletalMesh` (2 hệ thống độc lập; nếu item là Chaos Cloth có `RigidFallbackMesh`, chỉ bake fallback mesh khi bật cờ `bUseRigidFallbackForCloth`).
- Không thay đổi luồng runtime `CommitMergedMesh` (`RF_Transient`).

---

## 3. Thiết Kế Triển Khai

### Phase 1 — Core Editor Baker (`ForgityCharacterEditor`)
- Tạo helper `FForgitySkeletalMeshAssetBaker` (hoặc mở rộng `UForgityDataAssetEditorLibrary`) sử dụng `SkeletalMeshDescription` (đã có sẵn trong `ForgityCharacterEditor.Build.cs`):
  1. Dựng `FForgityMergeBuildResult` từ `FForgityLayerSolver` + `FForgitySkeletalMeshMergeBuilder::BuildMergedMesh(...)` (bật merge cho cả `Head` khi `bIncludeUnmergedBaseParts = true`).
  2. Tạo/nạp `UPackage` tại `DestPackagePath`, khởi tạo `USkeletalMesh` với cờ `RF_Public | RF_Standalone`.
  3. Gán `Skeleton`, `PhysicsAsset`, `RefSkeleton`, `Materials`, `ImportedBounds`.
  4. Ghi `BuildResult.LODs[0]` (positions, normals/tangents, UVs, vertex colors, skin weights, polygon groups theo material slot, morph target delta attributes) vào `FMeshDescription` qua `FSkeletalMeshAttributes`.
  5. Gọi `CommitMeshDescription(0)` → `Build()` → `MarkPackageDirty()` → `SavePackages(...)`.

### Phase 2 — Tích hợp UI `SForgityCharacterDebugger` & API Python
- Thêm nút **`Bake SKM`** trên thanh công cụ `SForgityCharacterDebugger` (mở hộp thoại chọn đường dẫn/tên hoặc mặc định lưu vào `/Game/Forgity/Characters/<Archetype>/<Char>/Baked/SKM_<Char>_<Preset>`).
- Expose hàm `BakeOutfitPresetToSkeletalMesh(...)` ra Python/Blueprint để có thể gọi tự động cuối pipeline (ví dụ xuất sẵn `SKM_<Char>_Full` cho Editor Preview).

### Phase 3 — Kiểm Thử Nghiệm Thu
- Bake 1 nhân vật có **Body + Head (52 ARKit Morphs) + Váy + Giày cao gót (`CHHShoes04`)**:
  - Mở `.uasset` trong **Skeletal Mesh Editor**: hiển thị đủ mesh, không xuyên da, không gập cổ chân, kéo thử morph `jawOpen` / `eyeBlinkLeft` hoạt động bình thường.
  - Đóng & mở lại UE Editor: asset load sạch không lỗi DDC/render data.
  - Gán làm Preview Mesh trong **IK Retargeter** và **PhysicsAsset Editor** hoạt động trơn tru.
  - Bấm sinh **Auto-LOD** (LOD1/LOD2) thành công.
