# Plan V1.1: ForgityCharacter — DevEx, Interfaces, Batch Baker & Slate Debugger

> **Ngày tạo:** 2026-12-18  
> **Kế thừa từ V1 (đã hoàn thành M0–M4):** [2026-12-18-forgity-character-unified-modular-system.md](file:///d:/FullStack/Automation/.agents/plans/2026-12-18-forgity-character-unified-modular-system.md)  
> **Project UE 5.8 đích:** `D:\Games\UnrealEngine\Projects\DazComparison\Plugins\ForgityCharacter\`  
> **Trạng thái:** P1–P4 Hoàn thành (V1.1 Complete & Cleaned — đã verify `UnrealEditor` + `RunUAT BuildPlugin` Win64 Editor/Game/Shipping & Python `py_compile`)

---

## 1. Mục tiêu & Vì sao tách riêng khỏi V1

V1 (M0–M4) đã hoàn thành toàn bộ lõi kỹ thuật (Layer-as-a-Group, Merge, Morph Remap, Baker, Culling/Push, Async, Dynamic Attachments) và build pass Win64 Editor/Shipping.  
V1.1 là đợt nâng cấp độc lập tập trung vào **trải nghiệm lập trình & tích hợp (DevEx)**, **fix Groom Binding**, và **công cụ Debug/Batch Bake** — tách riêng file plan giúp V1 giữ gọn như mốc nghiệm thu hoàn tất (dễ archive vào `.agents/plans/archive/2026-12/`).

---

## 2. Bảng đối chiếu Trước & Sau (Toàn bộ V1.1)

| Hạng mục | TRƯỚC (V1) | SAU (V1.1) |
| :--- | :--- | :--- |
| **Quản lý Character / Item** | Bắt buộc tạo `UCharacterBaseData` & `UModularItemData` riêng của plugin. | **Struct-First + `UInterface`:** Giữ `LayerConfig` làm DA; còn Character/Item truyền bằng Struct thuần (`FForgityModularItemSpec` / `FForgityCharacterBaseSpec`) hoặc qua `IForgityModularItemInterface` gắn lên `PDA_WardrobeItem` có sẵn. `UModularItemData` cũ tự implement interface để tương thích ngược. |
| **Định danh Slot / Layer / Id** | Dùng `FGameplayTag` (phải đăng ký tag) và khuyến khích điền `ItemId`. | Đổi sang **`FName`** gõ trực tiếp (ai dùng `GameplayTag` map qua `GetTagName()`). `ItemId` & `PartName` hoàn toàn **tùy chọn** (trống tự lấy `Mesh->GetFName()`). |
| **Lưu dữ liệu Bake (`LayerProxy`)** | Chỉ lưu bên trong `UModularItemData`. | Tạo **`UForgityLayerProxyUserData`** (`UAssetUserData`) lưu thẳng bên trong `.uasset` của `USkeletalMesh`. `Assembler` tự đọc nếu spec không truyền tường minh. |
| **Groom `BindingAsset` (`GRB_*`)** | Gộp `Head` vào `MergedMesh` làm lệch topology → Groom bị kéo tụt xuống chân. | Thêm cờ **`bMergeIntoUnifiedMesh`** trên `FForgityBasePartEntry` (mặc định `true`). Khi `false` (VD `Head` của Hero dùng Groom), giữ `Head` riêng chạy `SetLeaderPoseComponent` và attach `UGroomComponent` trực tiếp vào `HeadComponent` (khớp 100% topology gốc). |
| **Bake kho đồ hàng loạt** | Chỉ bake từng `UModularItemData` hoặc mảng `UModularItemData`. | Thêm **Batch Bake Folder / Selected `USkeletalMesh`** (và asset implement `IForgityModularItemInterface`): tự bật `Allow CPU Access`, skip món đã bake (có Force Re-bake), lưu vào `UAssetUserData` và **auto-save**. Python pipeline gọi được trực tiếp. |
| **Debug & Test kho đồ** | User phải tự dựng WBP để test mặc/tháo, MID, Morph, kiểm tra layer. | **Cửa sổ C++ Slate (`Tools → Forgity Character Debugger`):** 2 cột — trái là kho đồ (quét từ folder / `IForgityWardrobeCatalogInterface`, nút `Equip`/`Unequip`/`Bake`), phải là inspector nhân vật (Layer, tris trước→sau cull, số đỉnh push, checkbox `SetPartVisible`, MID + nút test tint, slider `MorphTargets`, `PoseOffsets`). |
| **Observability & Docs** | Chỉ log tổng số verts/tris/materials. | Log thời gian (ms) từng pha (`LayerSolver`, `MergeBuilder`, `MorphRemapper`, `CommitMergedMesh`) + guide ngắn test MID & thay đồ runtime. |

---

## 3. Lộ trình phân Phase (V1.1)

| Phase | Nội dung (Hạng mục) | Tiêu chí nghiệm thu |
| :---: | :--- | :--- |
| **P1** | **Core DevEx, Interfaces, `UAssetUserData` & Groom Fix** (`#1`, `#2`, `#3`, `#5`, `#6`, `#10` lõi) | Build pass `UnrealEditor` (`DazComparison`); test Groom `GR_LotusfallHair` + `GRB_LotusfallHair_Mandy` bám khít đầu khi `Head.bMergeIntoUnifiedMesh = false`; gọi được `AssembleCharacterFromSpecs` và `IForgityModularItemInterface`. |
| **P2** | **Batch Baker Folder & Auto CPU Access** (`#9`) | Chọn nhiều `SKM_*` hoặc 1 folder → tự bật `Allow CPU Access`, bake vào `UAssetUserData`, skip đã bake, tự save. |
| **P3** | **Slate Debug Tab (`Forgity Character Debugger`) + Docs** (`#7`, `#8`) | Mở được từ `Tools → Forgity Character Debugger` trong Editor; xem được Layer/Cull/Push/MID/Morph của Actor đang chọn và bấm `Equip`/`Unequip`/`Bake` từ kho đồ. |
| **P4** | **Dọn Legacy MVP trong Plugin + `UV_BodyProxy` trong Pipeline Python** *(Phương án B)* (`#4`) | Xóa `UCharacterBaseData`/`UModularItemData`/`FForgityCharacterRecipe`/`UForgityLayerProxyAssetAction`/legacy baker; bỏ `UV_BodyProxy` ở `optimize_character.py` & `prepare_wardrobe.py`; build pass `UnrealEditor` + `RunUAT BuildPlugin`. |

---

## 4. Danh sách 10 hạng mục tổng hợp (V1.1)

1. **Groom `BindingAsset` trên `MergedMesh`** (`bMergeIntoUnifiedMesh` trên `BasePart`).
2. **API Struct-First & Mapper** (`FForgityModularItemSpec`, `FForgityCharacterBaseSpec`, `AssembleCharacterFromSpecs`).
3. **Lưu `LayerProxy` qua `UAssetUserData`** (`UForgityLayerProxyUserData` trên `USkeletalMesh`).
4. **Dọn `UV_BodyProxy` / `BodyMask` trong pipeline Python** *(P4 — tùy chọn)*.
5. **Log thời gian (ms) từng pha** trong `LogForgityCharacter` + struct `FForgityAssemblyStats` (để Slate Debug UI đọc luôn!).
6. **Đơn giản hóa định danh (`FName` + `Id` tùy chọn)**.
7. **Slate Debug Tab trong Editor** (`Tools → Forgity Character Debugger`).
8. **Hướng dẫn test thực dụng (MID & Thay đồ runtime)**.
9. **Batch Bake Folder / Selected `USkeletalMesh`** (tự bật `Allow CPU Access` + skip đã bake + auto-save).
10. **`UInterface` quản lý kho đồ** (`IForgityModularItemInterface`, `IForgityCharacterBaseInterface`, `IForgityWardrobeCatalogInterface`).

---

## 5. Implementation Plan chi tiết — Phase P1 (Core DevEx, Interfaces, `UAssetUserData` & Groom Fix)

> **Cổng duyệt:** Chỉ triển khai sau khi User xác nhận.

### 5.1. Danh sách file tạo mới / cập nhật

**Tạo mới trong `Source/ForgityCharacter/Public/`:**
1. `Data/ForgityLayerProxyUserData.h` — `UForgityLayerProxyUserData : public UAssetUserData` chứa `TArray<FForgityItemLayerProxyData> LayerProxies`.
2. `Data/ForgityCharacterSpecs.h` — Các struct thuần dùng `FName` (không cần `GameplayTag`):
   - `FForgityBasePartSpec` (`PartName` optional, `Payload`, `bReceivesCullingMask`, `bPreserveMorphTargets`, `bMergeIntoUnifiedMesh = true`)
   - `FForgityCharacterBaseSpec` (`ArchetypeName`, `MasterSkeleton`, `MasterPhysicsAsset`, `MasterAnimClass`, `BaseParts`)
   - `FForgityModularItemSpec` (`ItemId` optional, `CompatibleArchetype`, `SlotName`, `ReplacedSlots`, `LayerName`, `IntraLayerPriority`, 5 cờ layering `bHideBaseBody`/`bCullInnerLayers`/`bCanBeCulledByOuter`/`bReceivesLayerPush`/`bContributesLayerHeight`, `Payload`)
   - `FForgityCharacterSpecRecipe` (`BaseSpec`, `LayerConfig`, `Items`, `LayerOverrides`)
3. `Interfaces/ForgityCharacterInterfaces.h` — 3 `UInterface` tối giản (`BlueprintType`):
   - `IForgityModularItemInterface` → `UFUNCTION(BlueprintNativeEvent, BlueprintCallable) FForgityModularItemSpec ToModularItemSpec() const;`
   - `IForgityCharacterBaseInterface` → `UFUNCTION(BlueprintNativeEvent, BlueprintCallable) FForgityCharacterBaseSpec ToCharacterBaseSpec() const;`
   - `IForgityWardrobeCatalogInterface` → `UFUNCTION(BlueprintNativeEvent, BlueprintCallable) void GetCatalogItems(TArray<FForgityModularItemSpec>& OutItems) const;`

**Cập nhật:**
4. `Data/ForgityCharacterLayerConfig.h` — Chuyển `LayerTag` → `LayerName` (`FName`), `SlotTag` → `SlotName` (`FName`), `ConflictsWith` → `TArray<FName>`.
5. `Data/ForgityCharacterBaseData.h` & `Data/ForgityModularItemData.h` — Implement `IForgityCharacterBaseInterface` / `IForgityModularItemInterface`, chuyển `GameplayTag` sang `FName`, thêm `bMergeIntoUnifiedMesh = true` trên `FForgityBasePartEntry` và `FName AttachToBasePartName = NAME_None` (optional) trên `FForgityGroomPayload`.
6. `Assembly/ForgityAssemblyTypes.h` — Chuyển `LayerTagOverride` → `LayerNameOverride` (`FName`), thêm `FForgityAssemblyStats` (`SolveMs`, `MergeMs`, `MorphMs`, `CommitMs`, `TotalVerts`, `TotalTris`, `CulledBaseTris`, `CulledItemTris`, `PushedVerts`, `NumMorphTargets`) và `TArray<FForgityDebugLayerSnapshot>` (lưu nhẹ trong registry debug theo `TargetComponent` cho P3 Slate UI đọc!).
7. `Assembly/ForgityLayerResolver.h` / `.cpp` — Nhận `TConstArrayView<FForgityModularItemSpec>` dùng `FName` thay vì `const UModularItemData*` & `FGameplayTag`.
8. `Assembly/ForgityCharacterAssembler.h` / `.cpp` & `ForgityAssembleCharacterAsyncAction.h` / `.cpp`:
   - Mở rộng lõi sang `AssembleCharacterFromSpecsSync` / `AssembleCharacterFromSpecsAsync` (và giữ `AssembleCharacterSync` / `AssembleCharacterAsync` gọi qua `ToCharacterBaseSpec()` / `ToModularItemSpec()`).
   - Tự đọc `UForgityLayerProxyUserData` từ `ItemMesh->GetAssetUserData<UForgityLayerProxyUserData>()` nếu payload không có `LayerProxies`.
   - Hỗ trợ `bMergeIntoUnifiedMesh = false` cho `BasePart`: spawn `USkeletalMeshComponent` riêng gắn `SetLeaderPoseComponent(TargetComponent)`, lưu vào `DynamicAttachments[PartName]`; khi spawn `UGroomComponent`, nếu `GroomPayload.AttachToBasePartName` khớp 1 `BasePart` unmerged (hoặc tự phát hiện `BindingAsset->GetTargetSkeletalMesh()` trùng mesh của `BasePart` unmerged đó), attach `UGroomComponent` trực tiếp vào component của `BasePart` đó!
   - Đo thời gian bằng `FPlatformTime::Seconds()` và log `FForgityAssemblyStats` trong `LogForgityCharacter`.

### 5.2. Lưu ý & Ranh giới đỏ (P1)

- **Breaking change nhẹ cho asset test cũ (M1–M3):** Vì đổi `FGameplayTag` → `FName` trên `LayerConfig` / `BaseData` / `ItemData`, 3–4 asset test trong `Content/Forgity/Systems/Wardrobe/Schemas/` (như `DA_CharacterConfig`, `DA_Panty`, `DA_Short`) sẽ cần điền lại tên `LayerName` / `SlotName` (`"Main"`, `"Underwear"`, `"Hair"`...).
- **Không** sửa `Plugins/ForgityWardrobe/` hay pipeline Python trong P1.

---

## 6. Implementation Plan chi tiết — Phase P2 (Batch Baker Folder, Auto CPU Access & Objects Async)

> **Cổng duyệt:** Chỉ triển khai sau khi User xác nhận.

### 6.1. Bảng đối chiếu Trước & Sau (P2)

| Hạng mục | TRƯỚC (Sau P1) | SAU (Sau P2) |
| :--- | :--- | :--- |
| **Ghi dữ liệu Bake** | Chỉ có `BakeItemLayerProxyData` ghi vào `UModularItemData` cũ; chưa ghi vào `UForgityLayerProxyUserData` trên `USkeletalMesh`. | Có `BakeMeshToUserData`, `BakeMeshesBatchToUserData`, `BakeObjectsBatchToUserData` (nhận `PDA_WardrobeItem` qua `IForgityModularItemInterface`), và `BakeFolderToUserData` (quét `AssetRegistry` cả thư mục). |
| **Bật `Allow CPU Access`** | Phải mở tay từng file `SKM_*` và tích `Allow CPU Access`. | Tự động bật `FSkeletalMeshLODInfo::bAllowCPUAccess = true` cho mọi LOD trên cả `BaseMesh` lẫn `ItemMesh` khi bake (cộng thêm helper `EnableCPUAccessOnMeshes`). |
| **Skip & Auto-Save** | Không skip món đã bake; user phải tự `Ctrl+Shift+S`. | Tùy chọn `bForceRebake` (mặc định `false` — skip nếu `UForgityLayerProxyUserData` đã có proxy khớp `ExpectedBaseTriangleCount` của `BaseMesh`) và `bAutoSave` (mặc định `true` — tự lưu các package đã thay đổi qua `UEditorLoadingAndSavingUtils::SavePackages`). |
| **Chạy Bake trong Editor** | Phải tự dựng `Asset Action Utility` Blueprint. | Cung cấp sẵn **`UForgityLayerProxyBakerLibrary`** (gọi được từ BP/Python) **và** **`UForgityLayerProxyAssetAction`** (C++ `UAssetActionUtility` — chuột phải thẳng vào nhiều `USkeletalMesh` / `PDA_WardrobeItem` / `UModularItemData` trong Content Browser → **Scripted Asset Actions → `Bake Layer Proxy To Mesh`**). |
| **Async từ `PDA_*` trong BP** | Chỉ có `Assemble Character From Specs Async` (phải tự loop `ToModularItemSpec`). | Thêm node Blueprint **`Assemble Character From Objects Async`** (nhận thẳng `BaseSource` + `TArray<UObject*> ItemSources` + `LayerConfig`, 2 pin `OnSuccess` / `OnFailure`). |
| **Tiện ích `Make Base Part / Item (Mesh)`** | Phải nối qua 2 node `Make Mergeable Mesh Payload` + `Make Forgity Base Part Spec`. | Thêm `MakeBasePartSpecFromMesh` & `MakeModularItemSpecFromMesh` (nhận thẳng `TSoftObjectPtr<USkeletalMesh>`, `BlueprintPure`). |

### 6.2. Danh sách file sẽ tạo / cập nhật

**Module Runtime (`Source/ForgityCharacter/`):**
1. [Public/Assembly/ForgityAssembleCharacterAsyncAction.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Public/Assembly/ForgityAssembleCharacterAsyncAction.h) & [.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/Assembly/ForgityAssembleCharacterAsyncAction.cpp) — Thêm `AssembleCharacterFromObjectsAsync`.
2. [Public/Assembly/ForgityCharacterAssembler.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Public/Assembly/ForgityCharacterAssembler.h) & [.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/Assembly/ForgityCharacterAssembler.cpp) — Thêm `MakeBasePartSpecFromMesh` và `MakeModularItemSpecFromMesh` (nhận thẳng `TSoftObjectPtr<USkeletalMesh>`, 1 node gọn).

**Module Editor (`Source/ForgityCharacterEditor/`):**
3. [ForgityCharacterEditor.Build.cs](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacterEditor/ForgityCharacterEditor.Build.cs) — Thêm `"AssetRegistry"` và `"Blutility"` vào `PrivateDependencyModuleNames`.
4. [Public/ForgityLayerProxyBakerLibrary.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacterEditor/Public/ForgityLayerProxyBakerLibrary.h) & [.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacterEditor/Private/ForgityLayerProxyBakerLibrary.cpp) — Thêm:
   - `FForgityBatchBakeOptions` (`Settings`, `bool bEnableCPUAccess = true`, `bool bForceRebake = false`, `bool bAutoSave = true`, `bool bRecursive = true`)
   - `FForgityBatchBakeReport` (`int32 TotalFound`, `int32 BakedCount`, `int32 SkippedCount`, `int32 FailedCount`, `TArray<FString> Errors`)
   - `EnableCPUAccessOnMesh(USkeletalMesh* Mesh)` & `EnableCPUAccessOnMeshes(const TArray<USkeletalMesh*>& Meshes, bool bAutoSave)`
   - `HasValidLayerProxyUserData(const USkeletalMesh* ItemMesh, const TArray<USkeletalMesh*>& BaseMeshes)`
   - `BakeMeshToUserData(USkeletalMesh* ItemMesh, const UObject* BaseSource, const FForgityBatchBakeOptions& Options, FString& OutError)`
   - `BakeMeshesBatchToUserData(const TArray<USkeletalMesh*>& ItemMeshes, const UObject* BaseSource, const FForgityBatchBakeOptions& Options)` → `FForgityBatchBakeReport`
   - `BakeObjectsBatchToUserData(const TArray<UObject*>& ItemObjects, const UObject* BaseSource, const FForgityBatchBakeOptions& Options)` → `FForgityBatchBakeReport`
   - `BakeFolderToUserData(const FString& ContentFolderPath, const UObject* BaseSource, const FForgityBatchBakeOptions& Options)` → `FForgityBatchBakeReport` *(hỗ trợ cả đường dẫn `/Game/...`, tự lọc `USkeletalMesh` và asset implement `IForgityModularItemInterface`, bỏ qua các `BaseMesh` của chính `BaseSource`!)*
5. [Public/ForgityLayerProxyAssetAction.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacterEditor/Public/ForgityLayerProxyAssetAction.h) & [Private/ForgityLayerProxyAssetAction.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacterEditor/Private/ForgityLayerProxyAssetAction.cpp) — `UForgityLayerProxyAssetAction : public UAssetActionUtility` (chuột phải vào `USkeletalMesh` / `PDA_WardrobeItem` / `UModularItemData` → **Scripted Asset Actions → `Bake Layer Proxy To Mesh`**).

### 6.3. Chi tiết kỹ thuật & Edge Cases (P2)

- **Bỏ qua chính `BaseMesh` khi bake folder:** Nếu user chạy `BakeFolderToUserData("/Game/Forgity/Characters/Genesis9/Mandy")`, thu thập tập `TSet<const USkeletalMesh*> BaseMeshSet` từ `BaseSource` và tự skip các `BaseMesh` đó (tránh bake `SKM_Mandy_Body` lên chính nó!).
- **Hiển thị tiến độ khi bake nhiều món:** Dùng `FScopedSlowTask` trong `BakeMeshesBatchToUserData` / `BakeObjectsBatchToUserData` (hiện thanh progress bar trong Editor & hỗ trợ nút Cancel khi bake 100+ món).
- **Trích xuất `BaseParts` linh hoạt từ `BaseSource`:** `BaseSource` có thể là bất kỳ `UObject*` implement `IForgityCharacterBaseInterface` (như `PDA_CharacterProfile` / `UCharacterBaseData`), **hoặc** 1 `USkeletalMesh*` đơn lẻ (tự coi là `PartName = Mesh->GetFName()`).
- **Lưu `UForgityLayerProxyUserData` đúng chuẩn UE5:** Dùng `ItemMesh->GetAssetUserData<UForgityLayerProxyUserData>()`; nếu chưa có thì `NewObject<UForgityLayerProxyUserData>(ItemMesh)` → `ItemMesh->AddAssetUserData(UserData)`. Cập nhật `UserData->LayerProxies` (thay thế entry trùng `TargetBasePartName`, giữ nguyên entry của archetype khác nếu 1 món đồ bake cho nhiều base!).
- **Ranh giới đỏ:** Không sửa `Plugins/ForgityWardrobe/` hay pipeline Python; đóng Editor trước khi build DLL.

### 6.4. Tiêu chí nghiệm thu & Kiểm thử (P2)

1. **Build Pass:** `UnrealEditor` (`DazComparison`) + `RunUAT BuildPlugin` (Win64 Editor + Game) ExitCode `0`.
2. **Test trên `DazComparison`:**
   - Chọn 4 món `DA_Mandy_XFBra`, `DA_Mandy_XFPanty`, `DA_Mandy_SUVestG9`, `DA_Mandy_SUShortsG9` (hoặc 4 `SKM_Mandy_*` tương ứng) → chuột phải → **Scripted Asset Actions → `Bake Layer Proxy To Mesh`** → chọn `DA_Mandy` → thấy thanh progress chạy, tự bật `Allow CPU Access`, tự save.
   - Bấm Play lại trên `BP_ForgityCharacter1` → các vết xuyên đen giữa bra/áo/quần biến mất, `LogForgityCharacter` in `CulledBase > 0`, `CulledItems > 0`, `PushedVerts > 0`.

---

## 7. Implementation Plan chi tiết — Phase P3 (Slate Debugger, `UToolMenus`, Physics Hook & Docs)

> **Cổng duyệt:** Chỉ triển khai sau khi User xác nhận. P3 hoàn thiện **V1.1** bằng giao diện debug C++ Slate 2 cột (không cần user dựng WBP), menu chuột phải C++ `UToolMenus` trong Content Browser (thay cho `EUB_*`), chân `ExtraItems` trên `Objects` Sync/Async, nối `MasterPhysicsAsset` cho `UnmergedBasePart` + `ChaosCloth`, và hướng dẫn test MID/thay đồ runtime.

### 7.1. Bảng đối chiếu Trước & Sau (P3)

| Hạng mục | TRƯỚC (Sau P2) | SAU (Sau P3 — V1.1 Complete) |
| :--- | :--- | :--- |
| **Debug & Kiểm tra kho đồ** | Phải mở Output Log đọc text hoặc tự dựng WBP. | Cửa sổ C++ Slate **`Tools → Forgity Character Debugger`** (2 cột): **trái** là Kho đồ (quét từ folder `/Game/...` hoặc `IForgityWardrobeCatalogInterface`, lọc tìm kiếm, trạng thái `Baked`/`Unbaked`, nút `Equip`/`Unequip`/`Bake`); **phải** là Inspector nhân vật đang chọn (thống kê `ms`/tris/cull/push, danh sách Layer từ trong ra ngoài, checkbox ẩn/hiện `SetPartVisible`, danh sách `MID` + nút test tint nhanh, slider kéo `MorphTargets`, và `PoseOffsets`). |
| **Menu chuột phải Content Browser** | Phải tự giữ 1 `EUB_BakeItemProxy` Blueprint (`UAssetActionUtility` C++ không tự hiện). | Đăng ký trực tiếp qua **`UToolMenus`** (`ContentBrowser.AssetContextMenu.SkeletalMesh` & `PrimaryDataAsset`) → chuột phải hiện ngay **Forgity Character → Bake Layer Proxy To Mesh...** (mở picker chọn `BaseSource` + `Options`). |
| **Kẹp món lẻ vào `Objects` API** | `AssembleCharacterFromObjectsSync/Async` chỉ nhận mảng `UObject*` (muốn thêm 1 Groom lẻ phải loop sang `Specs`). | Thêm tham số optional **`ExtraItems`** (`TArray<FForgityModularItemSpec>`) vào cả Sync và Async. |
| **PhysicsAsset cho Groom & Chaos Cloth** | Unmerged `HeadComp` không gán `MasterPhysicsAsset`; `ChaosClothComponent` chưa gọi `AddCollisionSource`. | Dùng **1 `MasterPhysicsAsset` duy nhất** cho toàn bộ `USkeleton`: gán `PartComp->SetPhysicsAsset(MasterPhysicsAsset)` (collision only, không simulate ragdoll riêng) cho unmerged `BasePart` (để Groom trên `Head` va chạm được với đầu/vai/ngực) và gọi `ClothComp->AddCollisionSource(TargetComponent, MasterPhysicsAsset)` cho `ChaosCloth`. |
| **Hướng dẫn test MID & Thay đồ** | Chưa có tài liệu hướng dẫn. | Thêm file docs ngắn gọn [docs/forgity-character-usage-guide.md](file:///d:/FullStack/Automation/docs/forgity-character-usage-guide.md) hướng dẫn thực dụng: setup Interface, batch bake, đổi `MID`, ẩn/hiện section, sơ-vin, và thay đồ/đổi Hero↔NPC runtime. |
| **Verify toàn bộ V1.1** | Mới check `UnrealEditor`. | Build pass cả `UnrealEditor` (`DazComparison`) lẫn `RunUAT BuildPlugin` (Win64 Editor + Game Development & Shipping). |

### 7.2. Danh sách file sẽ tạo / sửa

**Module Runtime (`Source/ForgityCharacter/`):**
1. [Public/Assembly/ForgityCharacterAssembler.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Public/Assembly/ForgityCharacterAssembler.h) & [.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/Assembly/ForgityCharacterAssembler.cpp):
   - Thêm `const TArray<FForgityModularItemSpec>& ExtraItems` (với `AutoCreateRefTerm = "ExtraItems"`) vào `AssembleCharacterFromObjectsSync`.
   - Trong `CommitAssemblyResult`: gán `PartComp->SetPhysicsAsset(Task.MasterPhysicsAsset)` + `SetCollisionEnabled(ECollisionEnabled::NoCollision)` cho `UnmergedBaseSpecs` (để Groom simulation đọc capsule collision mà không gây ragdoll); gọi `ClothComp->AddCollisionSource(TargetComponent, Task.MasterPhysicsAsset)` cho `UChaosClothComponent`.
   - Lưu thêm `FForgityCharacterSpecRecipe LastRecipe` + `FForgityAssemblyProfile LastProfile` + `FForgityAssembledCharacterHandle LastHandle` (dạng weak-safe) trong registry debug để Slate Debugger có thể bấm **Equip / Unequip / Toggle Visibility / Rebuild** trực tiếp trên Actor đang chọn trong PIE!
2. [Public/Assembly/ForgityAssembleCharacterAsyncAction.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Public/Assembly/ForgityAssembleCharacterAsyncAction.h) & [.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacter/Private/Assembly/ForgityAssembleCharacterAsyncAction.cpp) — Thêm `ExtraItems` vào `AssembleCharacterFromObjectsAsync`.

**Module Editor (`Source/ForgityCharacterEditor/`):**
3. [ForgityCharacterEditor.Build.cs](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacterEditor/ForgityCharacterEditor.Build.cs) — Thêm `"Slate"`, `"SlateCore"`, `"ToolMenus"`, `"LevelEditor"`, `"InputCore"`, `"PropertyEditor"`, `"ContentBrowser"`.
4. [Private/UI/SForgityCharacterDebugger.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacterEditor/Private/UI/SForgityCharacterDebugger.h) & [.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacterEditor/Private/UI/SForgityCharacterDebugger.cpp) — `SCompoundWidget` 2 cột (Splitter):
   - **Thanh trên:** Hiển thị Actor/`USkeletalMeshComponent` đang chọn (tự động bám `GEditor->GetSelectedActors()` hoặc nút **Refresh**), checkbox chọn nhanh Profile (`Cull`, `Push`, `Morph`, `DynamicAttachments`) + nút **Rebuild**.
   - **Cột trái (Kho đồ):** Ô nhập folder `/Game/...` + nút **Scan Folder** (tìm mọi `UPrimaryDataAsset` implement `IForgityModularItemInterface` và `USkeletalMesh`), ô Search, danh sách item kèm badge `[Baked]` / `[Unbaked]`, nút **`Equip` / `Unequip`** và **`Bake`**, cộng nút **`Bake All in Folder`**.
   - **Cột phải (Inspector):**
     - **Stats:** `Total / Solve / Merge / Morph / Commit (ms)`, `Verts`, `Tris`, `CulledBase`, `CulledItems`, `PushedVerts`.
     - **Layers & Parts:** Từng dòng (`LayerName`, `PartKey`, `Slot`, `Priority`, `OrigTris → KeptTris`, `PushedVerts`, checkbox bật/tắt `SetPartVisible`).
     - **MIDs & Quick Tint:** Liệt kê số MID của từng part + nút đổi màu ngẫu nhiên/reset parameter `TintColor` / `BaseColorTint` (nếu có) để test nhanh.
     - **Morph Targets:** Danh sách `UMorphTarget` trên `MergedMesh` kèm `SSlider` (`0..1`) kéo thử trực tiếp.
     - **Pose Offsets:** `RootZOffsetCm` và danh sách `BoneOffsets`.
5. [Public/ForgityCharacterEditorModule.h](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacterEditor/Public/ForgityCharacterEditorModule.h) & [Private/ForgityCharacterEditorModule.cpp](file:///d:/Games/UnrealEngine/Projects/DazComparison/Plugins/ForgityCharacter/Source/ForgityCharacterEditor/Private/ForgityCharacterEditorModule.cpp):
   - Đăng ký Nomad Tab **`ForgityCharacterDebugger`** vào menu **`Tools → Forgity Character Debugger`**.
   - Đăng ký menu chuột phải Content Browser qua **`UToolMenus`** (`ContentBrowser.AssetContextMenu.SkeletalMesh` và `ContentBrowser.AssetContextMenu.PrimaryDataAsset`) → mở popup `SWindow` nhỏ chọn `BaseSource` (dùng `SObjectPropertyEntryBox`) + `ForceRebake` → gọi `BakeObjectsBatchToUserData`.
   - Hủy đăng ký Tab Spawner & `UToolMenus` trong `ShutdownModule()`.

**Tài liệu:**
6. [d:\FullStack\Automation\docs\forgity-character-usage-guide.md](file:///d:/FullStack/Automation/docs/forgity-character-usage-guide.md) — Hướng dẫn test thực dụng: gắn `UInterface`, batch bake, dùng `MID`, ẩn/hiện section, sơ-vin, thay đồ & đổi Hero↔NPC runtime, dùng Slate Debugger.

### 7.3. Ranh giới đỏ & Edge Cases (P3)

- **An toàn `TWeakObjectPtr` trong Slate:** Cửa sổ Debugger có thể đang mở khi PIE dừng/khởi động lại; mọi truy cập `USkeletalMeshComponent*` / `UMaterialInstanceDynamic*` đều qua `TWeakObjectPtr` và kiểm tra `IsValid()`.
- **Không lưu rác trong Shipping:** Phần `LastRecipe`/`LastProfile` trong registry debug có thể bọc `#if WITH_EDITOR` để Shipping build không giữ reference thừa.
- **Không** sửa `Plugins/ForgityWardrobe/` hay pipeline Python trong P3.

---

## 8. Implementation Plan chi tiết — Phase P4 (Phương án B: Dọn Legacy MVP trong Plugin + `UV_BodyProxy` trong Pipeline Python)

> **Cổng duyệt:** Chỉ triển khai sau khi User xác nhận (`"thực thi P4"`).

### 8.1. Mục tiêu & Phạm vi

- **In-Scope:**
  1. Dọn toàn bộ các class, struct và hàm MVP V1 đã lỗi thời trong `Plugins/ForgityCharacter/` (vì V1.1 đã chuyển sang Struct-First + `UInterface` + `UForgityLayerProxyUserData` + `UToolMenus`).
  2. Dọn logic tạo/giữ `UV_BodyProxy` (UV1) trong `D:\Games\Forgity Workspace\Local Daz To Unreal\pipeline-scripts\blender\optimize_character.py` và `prepare_wardrobe.py` (giải phóng hoàn toàn kênh `UV1` chuẩn bị cho V2 `PageID`).
- **Out-of-Scope:**
  - **Không** sửa `Plugins/ForgityWardrobe/`.
  - **Không** xóa `UForgityCharacterLayerConfig` (`DA_CharacterConfig`) — vẫn giữ làm bảng cấu hình layer dùng chung.
  - Asset cũ trong Content Browser nếu còn (VD `EUB_BakeItemProxy.uasset`) do User tự xóa trong Editor.

### 8.2. Danh sách file sẽ xóa / cập nhật

#### A. Plugin `ForgityCharacter` (`D:\Games\UnrealEngine\Projects\DazComparison\Plugins\ForgityCharacter\`)
1. **Xóa 4 file thừa:**
   - `Source/ForgityCharacter/Public/Data/ForgityCharacterBaseData.h` (`UCharacterBaseData`, `FForgityBasePartEntry`)
   - `Source/ForgityCharacter/Public/Data/ForgityModularItemData.h` (`UModularItemData`)
   - `Source/ForgityCharacterEditor/Public/ForgityLayerProxyAssetAction.h` & `Private/ForgityLayerProxyAssetAction.cpp` (`UForgityLayerProxyAssetAction`)
2. **`Source/ForgityCharacter/Public/Assembly/ForgityAssemblyTypes.h`:**
   - Xóa forward declaration `UCharacterBaseData`, `UModularItemData` và struct `FForgityCharacterRecipe`.
3. **`Source/ForgityCharacter/Public/Assembly/ForgityCharacterAssembler.h` & `.cpp`:**
   - Xóa `AssembleCharacterSync`, `AssembleCharacterAsync`, `ConvertRecipeToSpecRecipe` và `#include "Data/ForgityCharacterBaseData.h"` / `"Data/ForgityModularItemData.h"`.
4. **`Source/ForgityCharacter/Public/Assembly/ForgityAssembleCharacterAsyncAction.h` & `.cpp`:**
   - Xóa `AssembleCharacterAsync` (chỉ giữ `AssembleCharacterFromSpecsAsync` và `AssembleCharacterFromObjectsAsync`).
5. **`Source/ForgityCharacterEditor/ForgityCharacterEditor.Build.cs`:**
   - Gỡ `"Blutility"` khỏi `PrivateDependencyModuleNames` (không còn dùng `UAssetActionUtility`).
6. **`Source/ForgityCharacterEditor/Public/ForgityLayerProxyBakerLibrary.h` & `.cpp`:**
   - Xóa `BakeItemLayerProxyData` và `BakeItemsBatch` (cùng forward declaration / `#include` của `UCharacterBaseData`, `UModularItemData`); giữ nguyên `BakeMeshToUserData`, `BakeMeshesBatchToUserData`, `BakeObjectsBatchToUserData`, `BakeFolderToUserData`, `BakeMeshLayerProxyData`.
7. **Dọn comment tham chiếu tên class cũ** trong `ForgityLayerProxyUserData.h`, `ForgityLayerProxyData.h`, `ForgityCharacterSpecs.h`.

#### B. Forgity Workspace Blender Scripts (`D:\Games\Forgity Workspace\Local Daz To Unreal\pipeline-scripts\blender\`)
8. **`optimize_character.py`:**
   - Xóa `PROXY_UV_NAME = "UV_BodyProxy"`, `ensure_deterministic_body_proxy_uv()`, và lời gọi ở bước bake (dòng ~1709); cập nhật bước dọn UV (dòng ~1487) chỉ giữ lại `UVMap` (`UV0`) sạch sẽ.
9. **`prepare_wardrobe.py`:**
   - Xóa `PROXY_UV_NAME = "UV_BodyProxy"`, `_needs_body_mask()` và các nhánh bảo tồn `UV_BodyProxy` ở bước bake/chuẩn hóa UV (giữ nguyên hành vi bake texture/material 1-slot).

### 8.3. Tiêu chí nghiệm thu (P4)

1. `UnrealEditor Win64 Development` (`DazComparison`) + `RunUAT BuildPlugin` (Win64 Editor + Game Development & Shipping) build pass `ExitCode = 0`.
2. Kiểm tra lại `ForgityCharacter` không còn `UCharacterBaseData` / `UModularItemData` / `FForgityCharacterRecipe` / `UForgityLayerProxyAssetAction`.
3. Chạy thử hoặc syntax-check `python -m py_compile` trên `optimize_character.py` và `prepare_wardrobe.py` pass, không còn `UV_BodyProxy` trong pipeline export chính.
