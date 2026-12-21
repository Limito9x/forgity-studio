# Master Plan: ForgityCharacter — Unified Modular Character System (UE 5.8)

> **Ngày tạo:** 2026-12-18  
> **Tài liệu nguồn:** [unified-modular-character-system.md](file:///d:/Games/Forgity%20Workspace/Local%20Daz%20To%20Unreal/unified-modular-character-system.md), [wardrobe-pipeline-notes.md](file:///d:/FullStack/Automation/docs/wardrobe-pipeline-notes.md)  
> **Trạng thái:** V1 Hoàn thành (M0–M4 BuildPlugin Win64 Editor & Shipping Pass) — Sẵn sàng test tổng thể & tinh chỉnh DevEx

---

## 1. Các quyết định kiến trúc đã chốt

1. **Layering — `Layer-as-a-Group` + `Base-Body-Anchored Height + Bitmask`:**
   - Thay đồ thị quan hệ từng cặp slot $O(N^2)$ bằng danh sách **Layer (Group)** có thứ tự từ trong ra ngoài (`Base < Underwear < Innerwear < Main < Outerwear < Over`). Nhiều item thuộc cùng 1 layer được đưa thẳng vào runtime như 1 nhóm thống nhất; xung đột cùng layer (VD sơ-vin `Shirt` ↔ `Pants`) xử lý bằng `IntraLayerPolicy` + `ItemLayerOverrides` / `IntraLayerPriority` trong `Recipe`.
   - Bỏ hoàn toàn `UV1` (`UV_BodyProxy`) và `BodyMask.png` từ Blender → **giải phóng 100% kênh `UV1` cho `PageID` ở V2**.
   - Dùng chính lưới `BaseBody` bất biến (`ArchetypeId`) làm hệ tọa độ chung: Editor-time bake `PackedCullingBits` (bitmask tam giác `BaseBody`) + `ReliefHeights` (sparse, lượng tử hóa `uint8`) + `VertexToBaseTri` / `VertexSelfHeight`. Runtime (Background Thread) chạy pass **cắt top-down** (`|=` bitmask) và pass **đẩy bottom-up** (so sánh `SelfHeight < CurrentMaxHeight + Clearance`, kèm 1–2 pass Laplacian smoothing trên welded vertex).
2. **Tổ chức Plugin — `ForgityCharacter` song song `ForgityWardrobe`:**
   - Tạo plugin mới `ForgityCharacter` gồm 2 module tách biệt: `ForgityCharacter` (Runtime) và `ForgityCharacterEditor` (Editor).
   - Giữ nguyên `ForgityWardrobe` cũ để không phá demo `BP_ForgityCharacter` hiện tại; kế thừa & tinh gọn những phần tốt (`LayerConfig`, `ComputePoseOffsetsFromMeshes`, `SwapSkeletalMeshPreservingMorphs`, `bHideBaseBody`).
3. **Project UE 5.8 đích:** `D:\Games\UnrealEngine\Projects\DazComparison` (UE **5.8.4** tại `C:\Program Files\Epic Games\UE_5.8`).

---

## 2. Bảng đối chiếu Trước & Sau (Before vs After Matrix)

| Hạng mục | TRƯỚC (`ForgityWardrobe` cũ) | SAU (`ForgityCharacter` — V1) |
| :--- | :--- | :--- |
| **Gắn lưới & Draw Call** | Nhiều `USkeletalMeshComponent` + `SetLeaderPoseComponent`; `StaticDuplicateObjectEx` clone từng mesh khi sửa. | **1 `USkeletalMesh` duy nhất** (Base + Mergeable Items) + `FForgityMergedPartBinding` (`MaterialSlotIndices` + `MID`). Groom/Cloth/Prop tách vào `DynamicAttachments`. |
| **Culling da Body** | Đọc `BodyMask.png` RGBA (256×256) qua `UV1` (`UV_BodyProxy`) rồi lọc tam giác ở runtime. | **Pre-baked `PackedCullingBits`** theo tam giác `BaseBody` (Editor tool dùng `GeometryCore`), runtime chỉ `|=` theo word `uint32` (< 1 ms). Vẫn giữ cờ `bHideBaseBody` cho đồ ren/xuyên thấu. |
| **Xung đột Slot** | `FForgityExclusiveRule` dùng `FName` trong `UForgityLayerRules`. | Chuẩn hóa sang **`FGameplayTag`** (`SlotTag` + `ReplacedSlots` + `ExclusiveRules` đối xứng trong `UForgityCharacterLayerConfig`). |
| **Phân tầng Layer** | Map từng cặp `InnerSlot -> OuterSlot` + `SwappedRelations` (Kahn's topo sort). | **`Layer-as-a-Group`**: danh sách tầng theo thứ tự (`Base < L1 < L2 < ...`), hỗ trợ nhiều item/layer + `IntraLayerPolicy` + `Recipe` override cho sơ-vin. |
| **Đẩy/Cắt giữa các lớp đồ** | `BodySurfaceGrid` (512×512) + `bSynthesizeMissingInnerMaskFromUV` + Laplacian đồng bộ trên Game Thread. | **Base-Body-Anchored Height + Bitmask** chạy 1 lần trên Background Thread lúc merge (cắt top-down + đẩy bottom-up + 1–2 pass Laplacian welded). Profile NPC có thể tắt pass push. |
| **High-Heel Pose Offset** | `ComputePoseOffsetsFromMeshes` (`RootZOffsetCm` + `FQuat` delta). | **Giữ nguyên & port sang** `UForgityPoseOffsetLibrary`, trả thẳng trong `FForgityAssembledCharacterHandle`. |
| **Morph Target** | Chỉ giữ morph curves khi swap (`SwapSkeletalMeshPreservingMorphs`). | Giữ helper + remap `OldVertexIndex -> NewVertexIndex` vào `FMorphTargetLODModel` và build `FMorphTargetVertexInfoBuffers`. |
| **StructUtils / UE 5.8 API** | Chưa dùng `TInstancedStruct`. | Dùng trực tiếp `StructUtils/InstancedStruct.h` từ **`CoreUObject`** (không thêm plugin `StructUtils` đã deprecated từ UE 5.5). |
| **Kênh `UV1`** | Bị `UV_BodyProxy` chiếm dụng. | **Trống 100%**, sẵn sàng cho `PageID` ở V2. |

---

## 3. Phạm vi (In-Scope / Out-of-Scope)

- **In-Scope (V1):** Plugin `ForgityCharacter` (`Runtime` + `Editor`), toàn bộ Data Contracts, `UForgityCharacterLayerConfig` (Layer-as-a-Group), `UForgityPoseOffsetLibrary`, Custom Skeletal Mesh Merge + `FForgityMergedPartBinding`, Morph Target Remap, Editor tool bake `FForgityLayerProxyData` (`GeometryCore`), Runtime top-down culling + bottom-up height push (kèm welded Laplacian), Async Assembly Pipeline, Dynamic Attachments (Groom/Chaos Cloth/Socket Prop + fallback).
- **Out-of-Scope (V1):** Gom Material `UTexture2DArray` + LUT (V2), Decorator/Tattoo overlay (V3), sửa pipeline Blender/Python hoặc `AC_Wardrobe` Blueprint UI, sửa `ForgityWardrobe` cũ, sửa `pack_starter_template.py`.

---

## 4. Lộ trình tổng quát (Master Roadmap)

| Milestone | Mục tiêu chính | Tiêu chí nghiệm thu |
| :---: | :--- | :--- |
| **M0** | **Scaffold & Data Contracts:** Plugin 2 module, Data Assets (`UPrimaryDataAsset`), 4 Payload (`TInstancedStruct`), `LayerConfig` + `LayerGroupResolver` (sắp xếp nhóm + xử lý slot conflict), `PoseOffsetLibrary`. | `RunUAT BuildPlugin` (Win64, UE 5.8) pass 0 errors; mở được Data Assets trong Editor. |
| **M1** | **MVP Merge & Section Map (Sync):** Gộp Base + Mergeable Items thành 1 `USkeletalMesh`, giữ thứ tự xác định (Base → Layer thấp → Layer cao), xuất `FForgityMergedPartBinding` (`MaterialSlotIndices` + MID), `ShowMaterialSection` độc lập. | Ghép được `SKM_Scarlett` / `SKM_Maya` + 2–3 item thành 1 `USkeletalMesh`, anim chạy khớp `G9_Skeleton`. |
| **M2** | **Morph Target Remap:** Bảng `OldVertexIndex -> NewVertexIndex`, dựng `FMorphTargetLODModel` + `FMorphTargetVertexInfoBuffers`, `SwapSkeletalMeshPreservingMorphs`, hỗ trợ `!WITH_EDITOR` guard. | Kéo morph curve trên `USkeletalMeshComponent` sau khi merge tác động đúng cả Base và Item, không lệch đỉnh. |
| **M3** | **Editor Baker + Runtime Layer Culling & Push:** Editor tool `UForgityLayerProxyBaker` (`GeometryCore`: AABB → BVH/SDF/closest point) bake `PackedCullingBits`, `ReliefHeights`, `VertexToBaseTri`, `VertexSelfHeight`. Runtime chạy cắt top-down + đẩy bottom-up + welded Laplacian smoothing (tôn trọng `FAssemblyProfile` và hash cache). | Da dưới đồ bị cắt sạch; mặc `Bra` + `Top` + `Jacket` không xuyên da/lớp trong; `UV1` không bị dùng; NPC tắt push vẫn cắt sạch. |
| **M4** | **Async Pipeline + Dynamic Attachments + Polish:** Chuyển toàn bộ gom buffer/cull/push/remap sang Background Thread; commit `USkeletalMesh` / `UMorphTarget` / `InitResources` & gắn Groom/Chaos Cloth/Socket Prop (kèm fallback khi `bAllowDynamicAttachments = false`) trên Game Thread; gắn `PoseOffsets` vào Handle. | Thay đồ runtime không khựng Game Thread; chuyển Hero ↔ NPC fallback tự động; cao gót trả đúng `RootZOffsetCm` & `BoneOffsets`. |

---

## 5. Implementation Plan chi tiết — Milestone M0 (Scaffold & Data Contracts)

> **Cổng duyệt:** Chỉ triển khai sau khi User xác nhận. M0 **không** chứa logic merge buffer hay `GeometryCore` baking — chỉ dựng khung plugin, Data Contracts chuẩn UE 5.8, bộ phân giải Layer-as-a-Group & Slot Conflict, và port `PoseOffsetLibrary`.

### 5.1. Danh sách file sẽ tạo / sửa

**Tạo mới trong `D:\Games\UnrealEngine\Projects\DazComparison\Plugins\ForgityCharacter\`:**
1. [ForgityCharacter.uplugin](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/ForgityCharacter.uplugin) — khai báo 2 module: `ForgityCharacter` (`Runtime`) và `ForgityCharacterEditor` (`Editor`), phụ thuộc plugin `HairStrands` và `ChaosClothAsset`.
2. [Source/ForgityCharacter/ForgityCharacter.Build.cs](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/ForgityCharacter.Build.cs) — Public: `Core`, `CoreUObject`, `Engine`, `GameplayTags`; Private: `RenderCore`, `RHI`, `HairStrandsCore`, `ChaosClothAssetEngine` (xác nhận tên module Chaos Cloth runtime của UE 5.8 khi build; hoặc khai báo `HairStrandsCore` + `ChaosClothAsset` ở Public nếu header lộ `TSoftObjectPtr<UGroomAsset>`).
3. [Source/ForgityCharacter/Public/ForgityCharacterModule.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Public/ForgityCharacterModule.h) & [Private/ForgityCharacterModule.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/ForgityCharacterModule.cpp) — `FForgityCharacterModule` + `DECLARE_LOG_CATEGORY_EXTERN(LogForgityCharacter, ...)`.
4. [Source/ForgityCharacter/Public/Data/ForgityItemPayloads.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Public/Data/ForgityItemPayloads.h) — `FForgityItemPayloadBase`, `FForgityMergeableMeshPayload`, `FForgityGroomPayload`, `FForgityDynamicClothPayload`, `FForgitySocketPropPayload`.
5. [Source/ForgityCharacter/Public/Data/ForgityLayerProxyData.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Public/Data/ForgityLayerProxyData.h) — `FForgityLayerProxyLODData`, `FForgityItemLayerProxyData` (dữ liệu pre-baked gắn trên `BaseBody`: `PackedCullingBits`, `ReliefTriIndices`, `ReliefHeights`, `VertexToBaseTri`, `VertexSelfHeights`, kèm `ExpectedBaseTriangleCount` & helper bitwise/quantize).
6. [Source/ForgityCharacter/Public/Data/ForgityCharacterLayerConfig.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Public/Data/ForgityCharacterLayerConfig.h) — `EForgityIntraLayerPolicy`, `FForgityLayerDefinition`, `FForgityExclusiveSlotRule`, `UForgityCharacterLayerConfig` (`UDataAsset`).
7. [Source/ForgityCharacter/Public/Data/ForgityCharacterBaseData.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Public/Data/ForgityCharacterBaseData.h) — `FForgityBasePartEntry`, `UForgityCharacterBaseData` (`UPrimaryDataAsset`).
8. [Source/ForgityCharacter/Public/Data/ForgityModularItemData.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Public/Data/ForgityModularItemData.h) — `UForgityModularItemData` (`UPrimaryDataAsset`).
9. [Source/ForgityCharacter/Public/Assembly/ForgityAssemblyTypes.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Public/Assembly/ForgityAssemblyTypes.h) — `FForgityAssemblyProfile`, `FForgityItemLayerOverride`, `FForgityCharacterRecipe`, `FForgityMergedPartBinding`, `FForgityBoneOffset`, `FForgityAssembledCharacterHandle`.
10. [Source/ForgityCharacter/Public/Assembly/ForgityLayerResolver.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Public/Assembly/ForgityLayerResolver.h) & [Private/Assembly/ForgityLayerResolver.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/Assembly/ForgityLayerResolver.cpp) — `FForgityResolvedLayerItem`, `FForgityResolvedLayerGroup`, `FForgityLayerResolver::Resolve(...)` (lọc xung đột `ReplacedSlots` + `ExclusiveSlotRules`, gom nhóm theo `LayerTag`, sắp xếp deterministically từ trong ra ngoài & áp dụng `ItemLayerOverrides` / `IntraLayerPriority`).
11. [Source/ForgityCharacter/Public/Utils/ForgityPoseOffsetLibrary.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Public/Utils/ForgityPoseOffsetLibrary.h) & [Private/Utils/ForgityPoseOffsetLibrary.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/Utils/ForgityPoseOffsetLibrary.cpp) — port `ComputePoseOffsetsFromMeshes` và `SwapSkeletalMeshPreservingMorphs` từ `ForgityWardrobe`.
12. [Source/ForgityCharacterEditor/ForgityCharacterEditor.Build.cs](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacterEditor/ForgityCharacterEditor.Build.cs) — Public: `Core`, `CoreUObject`, `Engine`, `ForgityCharacter`; Private: `UnrealEd`, `GeometryCore`, `SkeletalMeshDescription`, `AssetTools`.
13. [Source/ForgityCharacterEditor/Public/ForgityCharacterEditorModule.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacterEditor/Public/ForgityCharacterEditorModule.h) & [Private/ForgityCharacterEditorModule.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacterEditor/Private/ForgityCharacterEditorModule.cpp) — module rỗng sẵn sàng cho M3.

**Cập nhật:**
- [DazComparison.uproject](file:///d:/Games/UnrealEngine/Projects/DazComparison/DazComparison.uproject) — bật plugin `ForgityCharacter` (và `HairStrands`, `ChaosClothAsset` nếu cần thiết để mở trực tiếp trong Editor).

### 5.2. Đặc tả chi tiết Hợp đồng dữ liệu (M0)

- **`FForgityItemPayloadBase` (và 4 payload con):**
  - `FForgityMergeableMeshPayload`: `TSoftObjectPtr<USkeletalMesh> Mesh`, `TArray<TSoftObjectPtr<UMaterialInterface>> MaterialOverrides` (optional), `TArray<FForgityItemLayerProxyData> LayerProxies` (hỗ trợ 1 item che/tương tác nhiều `TargetBasePartName`, VD `Body` + `Head`).
  - `FForgityGroomPayload`: `TSoftObjectPtr<UGroomAsset> GroomAsset`, `TSoftObjectPtr<UGroomBindingAsset> BindingAsset`, `FName AttachSocketName`, `TSoftObjectPtr<USkeletalMesh> FallbackCardMesh`, `TArray<FForgityItemLayerProxyData> FallbackLayerProxies`.
  - `FForgityDynamicClothPayload`: `TSoftObjectPtr<UChaosClothAsset> ClothAsset` (hoặc `USkeletalMesh` + cloth asset; dùng `UChaosClothAsset` theo UE 5.8), `TSoftObjectPtr<USkeletalMesh> RigidFallbackMesh`, `TArray<FForgityItemLayerProxyData> FallbackLayerProxies`.
  - `FForgitySocketPropPayload`: `TSoftObjectPtr<UStaticMesh> StaticMesh`, `FName SocketName`, `FTransform RelativeTransform`.
  - Trên `UForgityModularItemData` & `FForgityBasePartEntry`: dùng `TInstancedStruct<FForgityItemPayloadBase>` với `meta = (ExcludeBaseStruct)` (từ `StructUtils/InstancedStruct.h` trong `CoreUObject`).
- **`FForgityItemLayerProxyData`:** (100% `UPROPERTY`-safe, không dùng `TBitArray` trực tiếp vì UHT không serialize được)
  - `FName TargetBasePartName`
  - `int32 ExpectedBaseTriangleCount = 0` (fail-fast nếu `BaseBody` đổi topology)
  - `int32 BaseTriangleCount = 0`
  - `TArray<uint32> PackedCullingBits` (mỗi `uint32` lưu 32 bit tam giác; helper `IsTriangleCulled(int32 TriIdx)`, `SetTriangleCulled(int32 TriIdx)`, `OrInto(TArray<uint32>& OutBits)` cực nhanh)
  - `float MaxReliefHeightCm = 4.0f`
  - `TArray<int32> ReliefTriIndices` + `TArray<uint8> ReliefHeights` (sparse, song song, `0..255` → `0..MaxReliefHeightCm`)
  - `TArray<int32> VertexToBaseTri` (LOD0, `INDEX_NONE` nếu đỉnh không gắn vào `BaseBody`)
  - `TArray<uint8> VertexSelfHeights` (LOD0, `0..255` → `0..MaxReliefHeightCm`; hoặc `float` — chọn `float` `VertexSelfHeightsCm` để tránh mất độ chính xác 0.015 cm khi so sánh với `ClearanceCm`, vẫn rất gọn: 8k đỉnh = 32 KB)
- **`UForgityCharacterLayerConfig`:**
  - `float DefaultClearanceCm = 0.15f`
  - `int32 PushSmoothIterations = 2`, `float PushSmoothFactor = 0.5f`
  - `TArray<FForgityLayerDefinition> Layers` (mỗi entry: `FGameplayTag LayerTag`, `EForgityIntraLayerPolicy IntraLayerPolicy` [`Ignore`, `CullByPriority`, `PushByPriority`], `float ClearanceOverrideCm` [`< 0` dùng default])
  - `TArray<FForgityExclusiveSlotRule> ExclusiveSlotRules` (`FGameplayTag SlotTag`, `FGameplayTagContainer ConflictsWith`)
- **`UForgityModularItemData`:**
  - `FName ItemId`, `FGameplayTag CompatibleArchetype`, `FGameplayTag SlotTag`, `FGameplayTagContainer ReplacedSlots`
  - `FGameplayTag DefaultLayerTag`, `int32 DefaultIntraLayerPriority = 0`
  - `bool bHideBaseBody = true`, `bool bCullInnerLayers = true`, `bool bCanBeCulledByOuter = true`, `bool bReceivesLayerPush = true`, `bool bContributesLayerHeight = true`
  - `TInstancedStruct<FForgityItemPayloadBase> Payload`
- **`FForgityAssemblyProfile`:**
  - `bool bPreserveMorphTargets = true`
  - `bool bCullHiddenGeometry = true`
  - `bool bEnableLayerPush = true` (tắt cho NPC để tối ưu CPU/RAM)
  - `bool bAllowDynamicAttachments = true` (tắt → fallback Groom/Cloth về `USkeletalMesh` để gộp)
  - `int32 MinLODIndex = 0`
- **`FForgityLayerResolver::Resolve`:**
  - Input: `const UForgityCharacterLayerConfig* Config`, `TConstArrayView<const UForgityModularItemData*> Items`, `const TArray<FForgityItemLayerOverride>& Overrides`.
  - Thứ tự ưu tiên khi xung đột slot: item đứng **sau** trong mảng `Items` (vừa mặc) loại bỏ item đứng trước nếu trùng `SlotTag`, nằm trong `ReplacedSlots`, hoặc đối xứng trong `ExclusiveSlotRules`.
  - Gom các item còn lại vào `TArray<FForgityResolvedLayerGroup>` theo thứ tự index trong `Config->Layers` (item có `LayerTag` không có trong `Config` sẽ log warning và đẩy vào group cuối `Unassigned` với `Ignore` policy — không crash).
  - Trong mỗi group, sắp xếp deterministically theo `(EffectiveIntraLayerPriority ASC, ItemId.LexicalLess())`.

### 5.3. Ranh giới đỏ & Edge Cases (M0)

- **Không** sửa bất kỳ file nào trong `Plugins/ForgityWardrobe/`.
- **Không** thêm plugin `StructUtils` (deprecated từ UE 5.5).
- **Không** thêm `GeometryCore` vào module Runtime `ForgityCharacter`.
- `FForgityItemLayerProxyData::ExpectedBaseTriangleCount` bắt buộc kiểm tra khi áp dụng ở M3 (nếu lệch → log warning & skip mask của item đó, không truy cập out-of-bounds).
- `FForgityLayerResolver` là pure C++ function (không tạo `UObject`, không đụng `UWorld`), an toàn tuyệt đối để gọi trên Background Thread ở M4.

### 5.4. Tiêu chí nghiệm thu & Kiểm thử (M0)

- Biên dịch độc lập plugin bằng Unreal Automation Tool (UE 5.8.4):
  ```powershell
  & "C:\Program Files\Epic Games\UE_5.8\Engine\Build\BatchFiles\RunUAT.bat" BuildPlugin `
    -Plugin="D:\Games\UnrealEngine\Projects\DazComparison\Plugins\ForgityCharacter\ForgityCharacter.uplugin" `
    -Package="D:\Games\UnrealEngine\Projects\DazComparison\Intermediate\BuiltPlugin\ForgityCharacter" `
    -TargetPlatforms=Win64 -Rocket
  ```
- Kết quả: Exit code `0`, sinh đầy đủ `UnrealEditor-ForgityCharacter.dll` và `UnrealEditor-ForgityCharacterEditor.dll`, không có warning deprecation từ API UE 5.8.

---

## 6. Implementation Plan chi tiết — Milestone M1 (MVP Merge & Section Map)

> **Cổng duyệt:** Chỉ triển khai sau khi User xác nhận. M1 tập trung gộp Base + Mergeable Items thành **1 `USkeletalMesh` duy nhất** chạy **đồng bộ (Sync)**, giữ section tách biệt theo từng `PartName` / `ItemId`, tạo `MID` + `FForgityMergedPartBinding`, và chừa sẵn 2 hook sạch cho **M2** (`SourceVertexToMergedVertex`) & **M3** (culling bitmask + position deltas) & **M4** (tách hoàn toàn CPU build thuần C++ khỏi Game Thread commit).

### 6.1. Bảng đối chiếu Trước & Sau (M1)

| Hạng mục | TRƯỚC (Sau M0) | SAU (Sau M1) |
| :--- | :--- | :--- |
| **Lắp ráp nhân vật** | Chỉ có Data Contracts & `FForgityLayerResolver` (chưa sinh được `USkeletalMesh`). | `UForgityCharacterAssembler::AssembleCharacterSync` nhận `Recipe` + `Profile` → tạo **1 `USkeletalMesh` duy nhất** và gắn lên `TargetComponent`. |
| **Gộp Vertex/Index/SkinWeight** | Chưa có. | `FForgitySkeletalMeshMergeBuilder::BuildMergedData` (pure C++, thread-safe) gom theo thứ tự xác định: `BaseParts` trước → `LayerGroup` từ trong ra ngoài. |
| **Remap `RefSkeleton` & `BoneMap`** | Chưa có. | Giữ nguyên bind pose của `MasterSkeleton` (hoặc `BaseMesh` đầu tiên); remap từng `Section.BoneMap` theo `BoneName`, tự append xương phụ (tóc/váy) chưa có mà **không ghi đè** pose gốc (tránh làm hỏng high-heel offset). |
| **Material & Điều khiển từng món** | Chưa có. | Mỗi `PartName`/`ItemId` giữ dải `MaterialSlotIndices` độc lập (chỉ gộp slot trùng `UMaterialInterface*` **trong cùng 1 món**). Tự tạo `UMaterialInstanceDynamic` + hỗ trợ `SetPartVisible` (`ShowMaterialSection`). |
| **High-Heel Pose Offset** | Đã port helper nhưng chưa nối vào luồng assemble. | Tự động gọi `ComputePoseOffsetsFromMeshes` sau khi load danh sách mesh và điền vào `OutHandle.RootZOffsetCm` & `OutHandle.BoneOffsets`. |
| **Hook cho M2 / M3 / M4** | Chưa có. | `BuildMergedData` xuất sẵn `SourceVertexToMergedVertex` (cho M2 Morph), nhận optional `CulledTriangleBits` & `VertexPositionDeltas` (cho M3), và không đụng `UObject`/`InitResources` (cho M4 Async). |

### 6.2. Danh sách file sẽ tạo / sửa

**Tạo mới trong `D:\Games\UnrealEngine\Projects\DazComparison\Plugins\ForgityCharacter\Source\ForgityCharacter\`:**
1. [Private/Merge/ForgitySkeletalMeshMergeBuilder.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/Merge/ForgitySkeletalMeshMergeBuilder.h) — Định nghĩa `FForgityMergeSourceEntry`, `FForgityMergedMaterialEntry`, `FForgityMergedSectionDesc`, `FForgityMergedLODData`, `FForgityMergeBuildResult`, và class `FForgitySkeletalMeshMergeBuilder` (`BuildMergedData` + `CommitMergedMesh`).
2. [Private/Merge/ForgitySkeletalMeshMergeBuilder.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/Merge/ForgitySkeletalMeshMergeBuilder.cpp) — Triển khai:
   - Xây dựng `MergedRefSkeleton` + ánh xạ `BoneName -> MergedBoneIndex` (dùng `FReferenceSkeletonModifier` cho xương phụ).
   - Gom `Positions`, `Tangents (X/Y/Z)`, `UVs` (tới `max(NumTexCoords)` across sources, tối đa `MAX_TEXCOORDS`), `Colors` (chỉ bật nếu có ít nhất 1 mesh nguồn dùng vertex color), `SkinWeights` (`FSoftSkinVertex`, giữ 8/12/16-bit flags), `Indices` (`uint16` nếu `< 65536` đỉnh, ngược lại `uint32`).
   - Vertex compaction (chỉ emit đỉnh có tam giác giữ lại) và ghi bảng `SourceVertexToMergedVertex[SourceIdx][OldVertIdx] = NewVertIdx`.
   - `CommitMergedMesh` (Game Thread): `NewObject<USkeletalMesh>(GetTransientPackage(), ..., RF_Transient)`, `SetSkeleton`, `SetPhysicsAsset`, `SetRefSkeleton`, `CalculateInvRefMatrices`, `SetImportedBounds`, `SetHasVertexColors`, `SetMaterials`, `AllocateResourceForRendering`, `AddLODInfo`, init từng GPU buffer (`FPositionVertexBuffer`, `FStaticMeshVertexBuffer`, `FColorVertexBuffer`, `FSkinWeightVertexBuffer`, `FMultiSizeIndexContainer`), tính `BuffersSize`, `InitResources`.
3. [Public/Assembly/ForgityCharacterAssembler.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Public/Assembly/ForgityCharacterAssembler.h) — `UForgityCharacterAssembler` (`UBlueprintFunctionLibrary`) với 3 BlueprintCallable API:
   - `AssembleCharacterSync(const FForgityCharacterRecipe& Recipe, const FForgityAssemblyProfile& Profile, USkeletalMeshComponent* TargetComponent, FForgityAssembledCharacterHandle& OutHandle, FString& OutError)` → trả `bool`.
   - `ReleaseAssembledHandle(FForgityAssembledCharacterHandle& Handle, USkeletalMeshComponent* TargetComponent)` → gọi `ReleaseResources()` an toàn cho `MergedMesh` transient cũ (tránh leak VRAM).
   - `SetPartVisible(USkeletalMeshComponent* TargetComponent, const FForgityAssembledCharacterHandle& Handle, FName PartKey, bool bVisible)` → bật/tắt `ShowMaterialSection` cho toàn bộ slot của `PartKey`.
4. [Private/Assembly/ForgityCharacterAssembler.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/Assembly/ForgityCharacterAssembler.cpp) — Điều phối: validate `Recipe.BaseData` / `MasterSkeleton` / `TargetComponent` → `FForgityLayerResolver::Resolve` → `LoadSynchronous()` các mesh `MergeableMesh` (và fallback của `Groom`/`DynamicCloth` khi `!Profile.bAllowDynamicAttachments`; trong M1 bỏ qua spawn component động vì thuộc M4) → `BuildMergedData` → `CommitMergedMesh` → giải phóng handle cũ (nếu có) → `SwapSkeletalMeshPreservingMorphs` → gán `MasterAnimClass` (nếu khác) → tạo `UMaterialInstanceDynamic` & điền `MergedPartBindings` → `ComputePoseOffsetsFromMeshes`.

*(Không cần sửa `.uplugin`, `.Build.cs`, hay `DazComparison.uproject` vì toàn bộ dependency đã có từ M0.)*

### 6.3. Chi tiết kỹ thuật & Edge Cases (M1)

- **Chênh lệch số LOD giữa Base và Item:** Nếu Base có 3 LOD nhưng 1 cái áo chỉ có LOD0, khi build LOD `k` (từ `Profile.MinLODIndex` trở đi), lấy `SrcLODIdx = FMath::Min(k, ItemNumLODs - 1)` để áo không bị biến mất ở LOD xa.
- **Chênh lệch `NumTexCoords` giữa các mesh:** `TargetNumUVs = max(1, max(SrcLOD.GetNumTexCoords()))`. Mesh nào ít kênh UV hơn thì các kênh thừa điền `FVector2f::ZeroVector`.
- **Giữ giới hạn `BoneMap` (không vượt `MAX_GPUSKIN_BONES`):** Giữ 1 `FSkelMeshRenderSection` tương ứng với mỗi section nguồn (không gộp 2 section khác `BoneMap`), nhưng **vẫn gộp `MaterialIndex`** nếu 2 section trong cùng 1 món dùng chung `UMaterialInterface*`.
- **Fail-fast khi thiếu CPU Access:** Kiểm tra `PositionVertexBuffer.GetVertexData() != nullptr` và `StaticMeshVertexBuffer.GetTangentData() != nullptr` trước khi đọc; nếu thiếu (VD mesh nguồn chưa bật `Allow CPU Access` trên packaged build) → log error rõ tên asset và skip/báo lỗi gọn, không crash.
- **16-bit vs 32-bit Index Buffer & SkinWeight:** Tự chọn `sizeof(uint32)` cho `MultiSizeIndexContainer` khi tổng đỉnh LOD `>= 65535` (lưới DAZ G9 + đồ rất dễ vượt 65k đỉnh!). `SkinWeightVertexBuffer` lấy `max(MaxBoneInfluences)`, `bUse16BitBoneIndex`, `bUse16BitBoneWeight` trên toàn bộ nguồn.
- **Ranh giới đỏ (Redlines):**
  - M1 **chưa** remap `UMorphTarget` (thuộc M2), **chưa** áp dụng culling bitmask / push (thuộc M3), **chưa** chạy async hay spawn `UGroomComponent` / `UChaosClothComponent` / `UStaticMeshComponent` (thuộc M4).
  - Không sửa `Plugins/ForgityWardrobe/`.

### 6.4. Tiêu chí nghiệm thu & Kiểm thử (M1)

1. **Build Pass:** Chạy `RunUAT.bat BuildPlugin` (UE 5.8.4, Win64) pass ExitCode `0` cho cả `UnrealEditor` và `UnrealGame` (Development + Shipping).
2. **Test thủ công trên `DazComparison` (User chạy trong Editor):**
   - Tạo `DA_Char_Scarlett` (`SKM_Scarlett`, `G9_Skeleton`) + 2 `UModularItemData` (VD `SKM_Scarlett_O1_M8LwDress`, `SKM_Scarlett_O1_MbReannHair`), bật `Allow CPU Access` trên các mesh nguồn.
   - Gọi `AssembleCharacterSync` từ Blueprint (`BeginPlay` hoặc nút test).
   - Xác nhận: `TargetComponent` chỉ còn **1 `USkeletalMesh`** chứa cả Body + Dress + Hair; animation chạy đúng skeleton; gọi `SetPartVisible("Dress", false)` ẩn đúng váy mà không ẩn Body; chỉnh scalar/vector trên `MergedPartBindings["Dress"].DynamicMaterials` chỉ đổi màu váy.

---

## 7. Implementation Plan chi tiết — Milestone M2 (Morph Target Remap)

> **Cổng duyệt:** Chỉ triển khai sau khi User xác nhận. M2 bảo toàn toàn bộ `UMorphTarget` (DAZ facial expressions, body shapes, JCMs, outfit fit morphs) khi gộp thành 1 `USkeletalMesh`, tôn trọng `FForgityAssemblyProfile::bPreserveMorphTargets` và `FForgityBasePartEntry::bPreserveMorphTargets`.

### 7.1. Bảng đối chiếu Trước & Sau (M2)

| Hạng mục | TRƯỚC (Sau M1) | SAU (Sau M2) |
| :--- | :--- | :--- |
| **Morph Targets sau khi merge** | Mất toàn bộ Morph Targets trên `USkeletalMesh` gộp. | Remap toàn bộ Morph Targets từ các nguồn hợp lệ sang `USkeletalMesh` gộp, giữ nguyên tên morph (`FName`) để AnimBP/ControlRig/Curve điều khiển bình thường. |
| **Xử lý đỉnh bị cắt ẩn / trùng đỉnh** | Chưa xử lý. | Tra bảng `SourceVertexToMergedVertex[SourceIdx][OldVertIdx]` — bỏ qua mọi delta có `NewIdx == INDEX_NONE`, cập nhật `SourceIdx` & `SectionIndices`. |
| **Section trùng đỉnh nhiều section** | Chỉ lưu 1 `NewIdx` đầu tiên trên `VertexRemap`. | Đổi `SourceVertexToMergedVertex` thành `TArray<TArray<TArray<int32>>>` (hoặc danh sách `NewIndices` theo section) để nếu 1 đỉnh gốc xuất hiện ở 2 section khác nhau, delta được áp dụng đủ cho mọi bản sao. |
| **GPU Morph Buffer (UE 5.8)** | Chưa init. | Gọi `RegisterMorphTarget(..., false)` + `InitMorphTargets()` + `MorphTargetVertexInfoBuffers.InitMorphResources(...)` trước `InitResources()`. |
| **Cooked/Shipping Build (`!WITH_EDITOR`)** | Chưa kiểm tra morph trên cooked. | Hỗ trợ đọc `GetMorphLODModels()` khi có CPU data (`WITH_EDITOR` hoặc non-compressed), log warning rõ ràng nếu morph bị nén/strip ở cooked build. |

### 7.2. Danh sách file sẽ tạo / sửa

**Tạo mới trong `D:\Games\UnrealEngine\Projects\DazComparison\Plugins\ForgityCharacter\Source\ForgityCharacter\`:**
1. [Private/Merge/ForgityMorphTargetRemapper.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/Merge/ForgityMorphTargetRemapper.h) — `FForgityMergedMorphTargetData` (`FName MorphName`, `TArray<FMorphTargetLODModel> LODModels`), và `FForgityMorphTargetRemapper::BuildMergedMorphTargets(...)` (pure C++, thread-safe) + `CommitMorphTargets(...)` (Game Thread).
2. [Private/Merge/ForgityMorphTargetRemapper.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/Merge/ForgityMorphTargetRemapper.cpp) — Gom tất cả `UMorphTarget` từ các nguồn có `bPreserveMorphTargets = true`, gộp các `UMorphTarget` trùng `MorphName` (VD `FBMHeavy` có cả trên Body lẫn Dress cùng hợp nhất thành 1 morph `FBMHeavy`!), remap `FMorphTargetDelta::SourceIdx`, tính `SectionIndices`, lọc morph rỗng, tạo `UMorphTarget` trên `MergedMesh` và build `FMorphTargetVertexInfoBuffers`.

**Cập nhật:**
3. [Private/Merge/ForgitySkeletalMeshMergeBuilder.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/Merge/ForgitySkeletalMeshMergeBuilder.h) & [.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/Merge/ForgitySkeletalMeshMergeBuilder.cpp) — Thêm `bool bPreserveMorphTargets = true` trên `FForgityMergeSourceEntry`, `bool bPreserveMorphTargets` tham số vào `BuildMergedData`, `TArray<FForgityMergedMorphTargetData> MergedMorphTargets` vào `FForgityMergeBuildResult`, và gọi `CommitMorphTargets` trước `MergedMesh->InitResources()`.
4. [Private/Assembly/ForgityCharacterAssembler.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/Assembly/ForgityCharacterAssembler.cpp) — Truyền `Part.bPreserveMorphTargets` (cho BaseParts) và `Profile.bPreserveMorphTargets` vào `BuildMergedData`.

### 7.3. Chi tiết kỹ thuật & Edge Cases (M2)

- **Gộp Morph trùng tên giữa nhiều nguồn:** Nếu cả `Body` và `Dress` đều có morph tên `BreastsSize` hoặc `FBMHeavy`, chỉ tạo **1 `UMorphTarget`** tên `BreastsSize` trên `MergedMesh`, chứa tất cả `FMorphTargetDelta` đã remap của cả `Body` và `Dress` → chỉ cần kéo 1 curve là cả da lẫn váy biến dạng đồng bộ!
- **Sắp xếp & khử trùng `FMorphTargetDelta::SourceIdx`:** `FMorphTargetVertexInfoBuffers::InitMorphResources` yêu cầu `Vertices` trong `FMorphTargetLODModel` được sắp xếp tăng dần theo `SourceIdx` và không trùng `SourceIdx`. Sau khi gộp & remap, luôn sort `Vertices` theo `SourceIdx` và dedup (nếu trùng `SourceIdx` thì giữ entry đầu).
- **Tính `SectionIndices`:** Duyệt `DstLOD.Sections` để đánh dấu section nào chứa ít nhất 1 `SourceIdx` trong `Vertices`, điền `LODModel.SectionIndices` (đảm bảo GPU morph shader chỉ chạy trên đúng các section có morph).
- **Profile NPC (`bPreserveMorphTargets = false`):** Bỏ qua hoàn toàn bước remap & không cấp phát `MorphTargetVertexInfoBuffers` (0 MB VRAM morph cho NPC).
- **Ranh giới đỏ:** M2 chạy Sync trên luồng hiện tại; phần Async tách sang Background Thread vẫn giữ nguyên thiết kế pure C++ (`BuildMergedMorphTargets` không tạo `UObject`) để M4 dùng lại trực tiếp.

### 7.4. Tiêu chí nghiệm thu & Kiểm thử (M2)

1. **Build Pass:** `UnrealEditor` (`DazComparison`) + `RunUAT BuildPlugin` (Win64 Editor + Game) ExitCode `0`.
2. **Test trên `DazComparison`:**
   - Gọi `SetMorphTarget` trên `BP_TestForgityCharacter` (VD biểu cảm mặt hoặc morph hình thể của `SKM_Scarlett`) → xác nhận lưới `Head`/`Body` + đồ vẫn biến dạng đúng, không bị văng đỉnh, và không mất giá trị morph khi gọi `AssembleCharacterSync` lại.
   - Đổi `Profile.bPreserveMorphTargets = false` → xác nhận `MergedMesh->GetMorphTargets().Num() == 0`.

---

## 8. Implementation Plan chi tiết — Milestone M3 (Editor Baker + Runtime Layer Culling & Push)

> **Cổng duyệt:** Chỉ triển khai sau khi User xác nhận. M3 hiện thực hóa toàn bộ cơ chế **Layer-as-a-Group + Base-Body-Anchored Height + Bitmask** (không cần `UV1`, không cần `BodyMask.png`, tự khớp mọi cặp $M \times N$ đồ DAZ).

### 8.1. Bảng đối chiếu Trước & Sau (M3)

| Hạng mục | TRƯỚC (Sau M2) | SAU (Sau M3) |
| :--- | :--- | :--- |
| **Bake dữ liệu che phủ** | `FForgityItemLayerProxyData` trống, chưa có tool tạo. | `UForgityLayerProxyBakerLibrary` (Editor module, dùng `GeometryCore` `FDynamicMesh3` + `TMeshAABBTree3`) bake 1 nút / 1 dòng Python cho từng item hoặc hàng loạt (`BakeItemsBatch`). |
| **Cắt da Body ẩn** | Chưa cắt — da dưới quần/áo vẫn vẽ & xuyên nhẹ. | Runtime `|=` word-level `PackedCullingBits` (< 1 ms) cho từng `BasePart` có `bReceivesCullingMask = true` (tôn trọng `bHideBaseBody`). Có `BorderErosionPasses` bảo vệ viền cổ/tay áo/cạp quần khi animate. |
| **Cắt lớp đồ trong** | Chưa cắt (`Bra` dưới `Shirt`/`Jacket` vẫn vẽ). | Pass **Top-Down** (`L_max → L_0`): `OR` dần bitmask layer trên (`bCullInnerLayers = true`); tam giác item dưới bị cắt nếu cả 3 đỉnh trỏ vào `BaseTri` đã bị che. |
| **Đẩy lớp đồ ngoài (`Push`)** | Chưa đẩy — 2 lớp đồ sát da dễ xuyên nhau. | Pass **Bottom-Up** (`L_0 → L_max`): theo dõi `CurrentMaxHeightCm[NumBaseTris]`; chỉ đẩy đỉnh khi `SelfHeight < CurrentMaxHeight + ClearanceCm` (áo rộng đẩy `0 cm`, không phồng bóng bay!), kèm 1–2 pass **Laplacian smoothing** theo welded vertex để không răng cưa & không rách UV seam. |
| **Sơ-vin cùng Layer** | Mới sắp thứ tự merge, chưa xử lý che/đẩy. | Tôn trọng `IntraLayerPolicy` (`Ignore` / `CullByPriority` / `PushByPriority`) + `EffectivePriority` từ `FForgityLayerResolver`. |
| **Profile NPC** | Chưa tối ưu culling/push. | `Profile.bCullHiddenGeometry` và `Profile.bEnableLayerPush` bật/tắt độc lập (NPC có thể tắt push, vẫn giữ culling). |

### 8.2. Danh sách file sẽ tạo / sửa

**Tạo mới trong module Editor (`Source/ForgityCharacterEditor/`):**
1. [Public/ForgityLayerProxyBakerLibrary.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacterEditor/Public/ForgityLayerProxyBakerLibrary.h) — `FForgityLayerBakeSettings` và `UForgityLayerProxyBakerLibrary` (`UBlueprintFunctionLibrary`):
   - `BakeItemLayerProxyData(UModularItemData* ItemData, const UCharacterBaseData* BaseData, const FForgityLayerBakeSettings& Settings, FString& OutError)`
   - `BakeItemsBatch(const TArray<UModularItemData*>& Items, const UCharacterBaseData* BaseData, const FForgityLayerBakeSettings& Settings)`
   - `BakeMeshLayerProxyData(const USkeletalMesh* ItemMesh, const USkeletalMesh* BaseMesh, FName TargetBasePartName, const FForgityLayerBakeSettings& Settings, FForgityItemLayerProxyData& OutProxyData, FString& OutError)`
2. [Private/ForgityLayerProxyBakerLibrary.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacterEditor/Private/ForgityLayerProxyBakerLibrary.cpp) — Thuật toán `GeometryCore`:
   - Đọc LOD0 render data của `BaseMesh` và `ItemMesh` sang `FDynamicMesh3` (giữ đúng thứ tự triangle `0 .. NumTris - 1` khớp với `MergeBuilder`).
   - **Pass 1 (`Base -> Item`):** Lọc thô AABB mở rộng `MaxCullRayDistanceCm` → bắn 4 tia từ `(P0, P1, P2, Centroid)` dịch lùi `RayStartBiasCm` (`-0.25 cm`) dọc `+TriNormal` vào `ItemBVH`. Đủ `MinHitsForCull` (mặc định `4/4`) → đánh dấu occluded. Ghi `ReliefHeights` sparse (`uint8`, `0..MaxReliefHeightCm`) nếu tia tâm chạm. Chạy `BorderErosionPasses` (mặc định `1` vòng) theo adjacency welded trên `BaseMesh` để chừa biên an toàn quanh viền vải.
   - **Pass 2 (`Item -> Base`):** Query `BaseBVH.FindNearestTriangle` trong bán kính `MaxVertexBindDistanceCm` (mặc định `8.0 cm`) → lưu `VertexToBaseTri[v]` (`INDEX_NONE` nếu xa hơn) và `VertexSelfHeightsCm[v]`.
   - Tự gọi `ItemData->Modify()` + `MarkPackageDirty()` sau khi bake (hỗ trợ cả `MergeableMeshPayload` lẫn `FallbackCardMesh` / `RigidFallbackMesh`).

**Tạo mới trong module Runtime (`Source/ForgityCharacter/`):**
3. [Private/Layer/ForgityLayerSolver.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/Layer/ForgityLayerSolver.h) — `FForgityLayerSolveItemInput`, `FForgityLayerSolveResult`, và `FForgityLayerSolver::Solve(...)` (pure C++, thread-safe — dùng lại cho M4 Async).
4. [Private/Layer/ForgityLayerSolver.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/Layer/ForgityLayerSolver.cpp) — Triển khai 3 pass: BaseBody OR culling → Top-Down inner-layer culling → Bottom-Up height push + welded 1-ring Laplacian smoothing (quantize vị trí 10 micron giống `ForgityMeshCuller` để giữ kín UV seam).

**Cập nhật:**
5. [Private/Assembly/ForgityCharacterAssembler.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/Assembly/ForgityCharacterAssembler.cpp) — Trích xuất `LayerProxies` tương ứng từ payload (hoặc `FallbackLayerProxies` khi fallback), gọi `FForgityLayerSolver::Solve(...)` trước `BuildMergedData`, và gán `CulledLOD0TriangleBits` + `LOD0PositionDeltas` vào từng `FForgityMergeSourceEntry`.

### 8.3. Chi tiết kỹ thuật & Edge Cases (M3)

- **An toàn topology mismatch:** Kiểm tra `Proxy.IsValidForBaseTriangleCount(BaseTriCount)` trước khi dùng; nếu `BaseBody` bị re-import đổi số tam giác → log warning rõ tên item/base và skip mask của item đó (không truy cập out-of-bounds).
- **Chồng 3+ lớp (`Bra → Shirt → Jacket`):** Sau khi `Shirt` được đẩy lên bởi `Bra`, cập nhật `CurrentMaxHeightCm[t] = max(CurrentMaxHeightCm[t], SelfHeight + PushedDelta)` để `Jacket` tự động cộng dồn và đẩy cao hơn `Shirt`.
- **Vùng không có đồ trong:** Nếu `CurrentMaxHeightCm[t] <= 0`, bỏ qua (không đẩy áo khoác ở vùng không có áo trong bên dưới).
- **Groom / Cloth fallback:** Nếu `!Profile.bAllowDynamicAttachments`, dùng `FallbackLayerProxies` của Groom/Cloth nếu đã bake.
- **Ranh giới đỏ:**
  - `GeometryCore` **chỉ** nằm trong module `ForgityCharacterEditor` (Runtime vẫn hoàn toàn nhẹ).
  - M3 chỉ bake/áp dụng trên **LOD0** (giữ nguyên kiến trúc V1).
  - Không sửa `Plugins/ForgityWardrobe/`.

### 8.4. Tiêu chí nghiệm thu & Kiểm thử (M3)

1. **Build Pass:** `UnrealEditor` (`DazComparison`) + `RunUAT BuildPlugin` (Win64 Editor + Game) ExitCode `0`.
2. **Test trên `DazComparison`:**
   - Chạy `BakeItemLayerProxyData` (qua Editor Utility Blueprint hoặc Python console) cho `Shorts`, `Bra`, `Top` / `Dress` trên `DA_Base_Scarlett` (hoặc `Maya`).
   - Vào PIE với `AssembleCharacterSync`:
     - Bật wireframe (`F2`) hoặc `SetPartVisible("Shorts", false)` → xác nhận da Body bên dưới quần **đã bị cắt sạch** (và chừa nhẹ 1 vòng viền quanh cạp quần/ống quần).
     - Mặc chồng `Bra` (`Underwear`) + `Top`/`Dress` (`Main`) → xác nhận `Bra` bị cắt phần che kín và `Top`/`Dress` tự đẩy nhẹ ra ngoài, không xuyên nhau, UV seam không bị rách.

---

## 9. Implementation Plan chi tiết — Milestone M4 (Async Pipeline + Dynamic Attachments)

> **Cổng duyệt:** Chỉ triển khai sau khi User xác nhận. M4 hoàn thiện **V1** bằng cách: (1) đẩy toàn bộ công việc CPU nặng (`LayerSolver` + `MergeBuilder` + `MorphTargetRemapper`) sang Background Thread kèm **Streamable Async Load**, (2) spawn/quản lý `DynamicAttachments` (`UGroomComponent`, `UChaosClothComponent`, `UStaticMeshComponent`) cho cả Sync lẫn Async, và (3) bảo vệ GC + chống race-condition khi thay đồ liên tục.

### 9.1. Bảng đối chiếu Trước & Sau (M4)

| Hạng mục | TRƯỚC (Sau M3) | SAU (Sau M4 — V1 Complete) |
| :--- | :--- | :--- |
| **Thực thi Assembly** | Chỉ có `AssembleCharacterSync` chạy toàn bộ trên Game Thread. | Có thêm **`UForgityAssembleCharacterAsyncAction`** (Blueprint Async node với 2 pin `OnSuccess` / `OnFailure`) và **`AssembleCharacterAsync`** (C++/BP delegate): load asset async qua `UAssetManager::GetStreamableManager()`, chạy `LayerSolver` + `MergeBuilder` + `MorphRemapper` trên **Background Thread**, chỉ `CommitMergedMesh` & gắn component trên Game Thread. |
| **Dynamic Attachments** | `Groom`, `DynamicCloth`, `SocketProp` chỉ chạy nhánh fallback khi `!bAllowDynamicAttachments`, chưa spawn component động. | Khi `bAllowDynamicAttachments == true`, tự spawn & attach `UGroomComponent` (`SetGroomAsset(Asset, Binding, true)`), `UChaosClothComponent` (`SetClothAsset` + `SetLeaderPoseComponent`), và `UStaticMeshComponent` (gắn `SocketName` + `RelativeTransform`) cho cả `BaseParts` (VD lông mi Groom G9) lẫn `Items`, lưu vào `Handle.DynamicAttachments`. |
| **Ẩn/hiện bộ phận động** | `SetPartVisible` mới ẩn/hiện `MergedPartBindings`. | Mở rộng `SetPartVisible` hỗ trợ luôn `DynamicAttachments` (`SetVisibility(bVisible, true)`). |
| **An toàn GC & Race Condition** | Chưa có. | Giữ `TStrongObjectPtr<UObject>` cho toàn bộ asset trong suốt tác vụ async (giải phóng trên Game Thread). Dùng `RequestId` tăng dần theo `FObjectKey(TargetComponent)` để tự động hủy kết quả cũ nếu người chơi thay đồ nhanh liên tiếp. |
| **Verify toàn bộ V1** | Mới check `UnrealEditor`. | Build pass cả `UnrealEditor` (`DazComparison`) lẫn `RunUAT BuildPlugin` (Win64 Editor + Game Development & Shipping). |

### 9.2. Danh sách file sẽ tạo / sửa

**Tạo mới trong `D:\Games\UnrealEngine\Projects\DazComparison\Plugins\ForgityCharacter\Source\ForgityCharacter\`:**
1. [Public/Assembly/ForgityAssembleCharacterAsyncAction.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Public/Assembly/ForgityAssembleCharacterAsyncAction.h) & [Private/Assembly/ForgityAssembleCharacterAsyncAction.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/Assembly/ForgityAssembleCharacterAsyncAction.cpp) — `UForgityAssembleCharacterAsyncAction` (`UBlueprintAsyncActionBase`) expose node Blueprint **`Assemble Character Async`** với 2 pin `OnSuccess(Handle)` và `OnFailure(ErrorMessage)` (gọi `SetReadyToDestroy()` khi hoàn tất/hủy).

**Cập nhật:**
2. [Public/Assembly/ForgityCharacterAssembler.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Public/Assembly/ForgityCharacterAssembler.h) & [Private/Assembly/ForgityCharacterAssembler.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/Assembly/ForgityCharacterAssembler.cpp):
   - Tách dùng chung 2 helper nội bộ: `PrepareAssemblySnapshot(...)` (Game Thread, thu thập toàn bộ asset đã load + copy `LayerProxies` + `DynamicAttachmentSpecs`) và `CommitAssemblyResult(...)` (Game Thread, commit `MergedMesh`, swap mesh, tạo MIDs, spawn `DynamicAttachments`, tính `PoseOffsets`, giải phóng `PreviousHandle`).
   - Thêm hàm tĩnh `AssembleCharacterAsync(const FForgityCharacterRecipe& Recipe, const FForgityAssemblyProfile& Profile, USkeletalMeshComponent* TargetComponent, FForgityAssembledCharacterHandle PreviousHandle, TFunction<void(bool, FForgityAssembledCharacterHandle&&, const FString&)> OnComplete)` (và helper `RegisterComponentRequestId` / `IsRequestCurrent` chống race-condition).
   - Cập nhật `SetPartVisible` kiểm tra thêm `Handle.DynamicAttachments`.

*(Không cần sửa `.uplugin` hay `.Build.cs` vì `HairStrandsCore` và `ChaosClothAssetEngine` đã có từ M0.)*

### 9.3. Chi tiết kỹ thuật & Edge Cases (M4)

- **Thứ tự giải phóng `TStrongObjectPtr`:** Toàn bộ `TStrongObjectPtr<UObject>` trong `TSharedRef<FForgityAsyncAssemblyTask>` chỉ được reset/hủy trong callback `AsyncTask(ENamedThreads::GameThread, ...)` để tuân thủ quy tắc GC của UE5.
- **Actor bị destroy khi đang assemble:** Trước khi commit trên Game Thread, kiểm tra `WeakTargetComp.IsValid() && IsValid(WeakTargetComp->GetOwner()) && !WeakTargetComp->IsBeingDestroyed()` và `IsRequestCurrent(TargetKey, RequestId)`. Nếu không thỏa mãn → hủy bỏ âm thầm, giải phóng `KeepAliveObjects`, gọi `OnFailure("Cancelled")`.
- **Tránh leak `DynamicAttachments` khi thay đồ:** `CommitAssemblyResult` gọi `ReleaseAssembledHandle(PreviousHandle, nullptr)` (xóa toàn bộ `UGroomComponent` / `UChaosClothComponent` / `UStaticMeshComponent` cũ & `ReleaseResources()` `MergedMesh` cũ) trước khi gắn bộ mới.
- **Chaos Cloth & Groom attachment:**
  - `UGroomComponent`: `NewObject<UGroomComponent>(Owner, ..., RF_Transient)` → `SetGroomAsset(GroomAsset, BindingAsset, true)` → `SetupAttachment(TargetComponent, AttachSocketName)` → `RegisterComponent()`.
  - `UChaosClothComponent`: `NewObject<UChaosClothComponent>(Owner, ..., RF_Transient)` → `SetClothAsset(ClothAsset)` → `SetLeaderPoseComponent(TargetComponent)` → `SetupAttachment(TargetComponent)` → `RegisterComponent()`.
  - `UStaticMeshComponent`: `NewObject<UStaticMeshComponent>(Owner, ..., RF_Transient)` → `SetStaticMesh(StaticMesh)` → `SetRelativeTransform(RelativeTransform)` → `SetupAttachment(TargetComponent, SocketName)` → `RegisterComponent()`.
- **Ranh giới đỏ:** Không sửa `Plugins/ForgityWardrobe/`; không thay đổi Data Contracts cũ để không vỡ asset test user đã tạo ở M1–M3.

### 9.4. Tiêu chí nghiệm thu & Kiểm thử (M4)

1. **Build Pass:** `UnrealEditor` (`DazComparison`) + `RunUAT BuildPlugin` (Win64 Editor + Game Development & Shipping) ExitCode `0`.
2. **Test trên `DazComparison`:**
   - Thay `Assemble Character Sync` bằng **`Assemble Character Async`** trong `BP_TestForgityCharacter` → kiểm tra nhận `OnSuccess` mượt mà, không khựng khung hình.
   - Bật `bAllowDynamicAttachments = true` với 1 `SocketProp` (hoặc `Groom` / `ChaosCloth`) → component tự spawn & gắn đúng vào `TargetComponent`, gọi `SetPartVisible` ẩn/hiện được.
   - Tắt `bAllowDynamicAttachments = false` → Groom/Cloth tự fallback về `FallbackCardMesh` / `RigidFallbackMesh` và gộp vào `MergedMesh`.
   - Bấm đổi đồ nhanh 5–10 lần liên tiếp → chỉ hiển thị bộ đồ cuối cùng, không sót component rác hay leak `MergedMesh`.

---

## 10. Danh sách tổng hợp tinh chỉnh — Đợt V1.1 (DevEx, Tích hợp & Fix)

> **Ghi chú:** Tổng hợp từ kết quả test thực tế V1 (M0–M4). Chưa lập Implementation Plan chi tiết; sẽ bổ sung thêm các góp ý khác của User trước khi chốt scope & triển khai.

| # | Hạng mục | Nhóm | Ưu tiên | Mô tả ngắn |
| :-: | :--- | :--- | :-: | :--- |
| 1 | **Groom `BindingAsset` trên `MergedMesh`** | Bug Fix | Cao | Thêm cờ `bMergeIntoUnifiedMesh` trên `FForgityBasePartEntry` (hoặc tự động tách khi Hero dùng Groom có `BindingAsset` trỏ vào `BasePart` đó) để giữ `Head` riêng chạy `SetLeaderPoseComponent` — giữ nguyên 100% topology gốc cho `GRB_*` và attach `UGroomComponent` trực tiếp vào `HeadComponent`. NPC tắt `bAllowDynamicAttachments` vẫn gộp bình thường. |
| 2 | **API Struct-First & Mapper** | DevEx | Cao | Bổ sung `FForgityBasePartSpec` / `FForgityModularItemSpec` + hàm `AssembleCharacterFromSpecs` (Sync & Async) để project có sẵn `PDA_WardrobeItem` / DataTable / Inventory riêng chỉ cần viết Mapper sang struct, không bị ép duy trì 2 bộ Data Asset song song. |
| 3 | **Lưu `LayerProxy` qua `UAssetUserData`** | DevEx | Cao | Tạo `UForgityLayerProxyUserData : public UAssetUserData` gắn thẳng vào `USkeletalMesh` (`.uasset`), không cần tạo `UModularItemData` chỉ để chứa dữ liệu bake. `Assembler` tự đọc `GetAssetUserData` nếu spec không truyền `LayerProxies` tường minh. |
| 4 | **Dọn `UV_BodyProxy` / `BodyMask` trong pipeline Python** | Cleanup | Trung bình | Gỡ `ensure_deterministic_body_proxy_uv` (`optimize_character.py`), `_needs_body_mask` / `PROXY_UV_NAME` (`prepare_wardrobe.py`), và dọn test cũ `generate_body_mask` sau khi xác nhận ngừng dùng `ForgityWardrobe` cũ (giải phóng `UV1` 100% cho V2). |
| 5 | **Log thời gian (ms) từng pha** | Observability | Trung bình | In thời gian chạy (ms) của `LayerSolver`, `MergeBuilder`, `MorphRemapper`, và `CommitMergedMesh` trong `LogForgityCharacter` để tiện benchmark. |
| 6 | **Đơn giản hóa định danh (`FName` + `Id` tùy chọn)** | DevEx | Cao | Để `ItemId` / `PartName` hoàn toàn **tùy chọn** (trống thì tự lấy `Mesh->GetFName()`). Đổi `SlotTag` / `LayerTag` / `ArchetypeId` từ `FGameplayTag` (rườm rà khi phải đăng ký tag) sang **`FName`** gõ trực tiếp (ai dùng `GameplayTag` vẫn gọi `GetTagName()` sang được). |
| 7 | **Slate Debug Tab trong Editor (`Tools → Forgity Character Debugger`)** | Tooling / Debug | Cao | Giao diện C++ Slate viết sẵn (user không cần dựng WBP). Chọn Actor trong PIE/Viewport sẽ hiện: danh sách Layer từ trong ra ngoài, từng item (Slot, Priority, Merged/Dynamic, số tris trước→sau cull, số đỉnh bị push), checkbox bật/tắt `SetPartVisible`, danh sách MID + nút test tint nhanh, slider kéo thử `MorphTargets`, và `PoseOffsets`. |
| 8 | **Hướng dẫn test thực dụng (MID & Thay đồ runtime)** | Docs | Trung bình | Viết guide ngắn từng bước (kèm cấu trúc node Blueprint cụ thể) cho: đổi thông số `MID` qua `MergedPartBindings`, ẩn/hiện section, và thay đồ/đổi `Profile` Hero ↔ NPC lúc runtime. |
| 9 | **Batch Bake Folder / Selected `USkeletalMesh`** | Tooling | Cao | Cho phép bake 1 lượt cả thư mục hoặc nhiều `USkeletalMesh` đang chọn vào `UAssetUserData`, tự bật `Allow CPU Access = true`, tùy chọn bỏ qua món đã bake (Force Re-bake), và tự Save All. Python pipeline gọi được trực tiếp. |
| 10 | **`UInterface` quản lý kho đồ (`Item` & `Catalog`)** | Architecture / DevEx | Cao | Thêm `IForgityModularItemInterface` (`ToModularItemSpec`), `IForgityCharacterBaseInterface` (`ToCharacterBaseSpec`), và `IForgityWardrobeCatalogInterface` (`GetCatalogItems`) làm cầu nối mỏng cho Runtime, Batch Baker và Slate Debug UI. |

> **Kế hoạch triển khai chi tiết V1.1 đã được tách sang file riêng:** [2026-12-18-forgity-character-v1.1-devex-and-tooling.md](file:///d:/FullStack/Automation/.agents/plans/2026-12-18-forgity-character-v1.1-devex-and-tooling.md).
