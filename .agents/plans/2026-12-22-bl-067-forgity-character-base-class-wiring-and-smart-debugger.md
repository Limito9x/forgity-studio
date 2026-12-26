# Kế Hoạch BL-067 — Nối Base Class DataAsset vào Pipeline, Groom Guard, Outfit Preset & Slate Debugger Thông Minh

> **Trạng thái:** `Draft` (chờ duyệt) | **Ngày lập:** `2026-12-22` | **Thuộc:** nhánh Pipeline/Plugin của `BL-063` (KHÔNG đụng hạ tầng Studio/Runner).
> **Phạm vi code:** plugin `ForgityCharacter` (`D:\Games\UnrealEngine\Projects\DazComparison\Plugins\ForgityCharacter\`) + `pipeline-scripts/` (`D:\Games\Forgity Workspace\Local Daz To Unreal\`).

---

## 1. Bối Cảnh & Vấn Đề Đã Xác Nhận

Sau khi reparent `PDA_CharacterProfile` → `UForgityCharacterBaseDataAsset`, `PDA_WardrobeItem`/`PDA_Groom` → `UForgityModularItemDataAsset`:

| # | Vấn đề quan sát được | Nguyên nhân (đã xác minh / suy luận) |
| :-- | :-- | :-- |
| 1 | Import chạy xong **không điền** `BaseParts`, `MasterSkeleton`, `MasterPhysicsAsset`, `Payload`... | Python đang ghi biến BP cũ (`Parts`); `BaseParts`/`Payload` là `TInstancedStruct` → UE 5.8 Python không `set_editor_property` trực tiếp được *(suy luận — cần thử xác minh ở P1)* |
| 2 | `MasterAnimClass` (`G9_RTG_ABP`) chưa được pipeline gán | Chưa có bước nào trong import ghi biến này |
| 3 | Không tự dựng `DA_<Hair>` cho Groom | `import_hair_groom.py` chỉ tạo `GR_*`, `MI_*`, `GRB_*` |
| 4 | Assembler vẫn spawn Groom khi chưa có Binding | `ForgityCharacterAssembler.cpp` chỉ `Warning` rồi gắn unbound (nguồn gốc tóc tụt ra sau trán) |
| 5 | Chưa có preset lưu "nhân vật + combo đồ" | Chưa có class/asset tương ứng |
| 6 | Debugger gõ tay Slot/Layer, danh sách đồ không nhóm theo nhân vật | `SForgityCharacterDebugger` hiện là text box + list phẳng |
| 7 | Bake LayerProxy chưa tự chạy lúc import đồ | Không có lời gọi `ForgityLayerProxyBakerLibrary` trong `pipeline-scripts/unreal/` (đã `rg` — 0 kết quả) |
| 8 | Preset export FBX có thể làm mất morph/IK | `BlenderUE5_8.py`: `use_mesh_modifiers=True`, `use_armature_deform_only=True` *(cần test xác nhận trên FBX thật)* |

---

## 2. Phạm Vi

### In-Scope
- **P0:** Sửa preset `BlenderUE5_8.py` + checklist `override_existing`.
- **P1:** C++ `UForgityDataAssetEditorLibrary` (3 hàm Configure) + nối Python (`import_character`, `import_wardrobe`, `import_hair_groom`).
- **P2:** Groom unbound guard; `UForgityOutfitPresetDataAsset`; kiểm tra luồng đổi nhân vật runtime.
- **P3:** Nâng cấp `SForgityCharacterDebugger` (dropdown Slot/Layer tự quét, nhóm theo nhân vật, mục Groom riêng, Load/Save Preset).
- **P4:** Tự gọi bake LayerProxy trong `import_wardrobe.py`.
- **P5:** 2 lượt chạy hồi quy full pipeline (Mandy + Eva).

### Out-of-Scope (ghi nhận, không làm lần này)
- Hạ tầng Studio/Runner: `BL-064` (bundle helper), `BL-065` (pin JSON), `BL-066` (warning protocol/history UI).
- Multi-LOD merge, `ForgityCharacter` V2 (`UTexture2DArray`).
- Property Matrix/Excel-like editor tùy biến (dùng sẵn Property Matrix của UE trên base class).
- ARKit `ABP_Head` + `RunUAT BuildPlugin` (vẫn thuộc M4 của `BL-063`).

---

## 3. Các Quyết Định Cần Chốt (Options & Khuyến Nghị)

### D1 — Python ghi `TInstancedStruct` (`BaseParts`, `Payload`) bằng cách nào?
| Option | Ưu | Nhược |
| :-- | :-- | :-- |
| **A. C++ helper `ConfigureXxxDataAsset` (khuyến nghị)** | Giống `ConfigureChaosClothAsset` đã chạy ổn; type-safe; 1 lời gọi/asset | Thêm 1 file C++, phải build |
| B. Python dùng `import_text` / struct text | Không đụng C++ | Cú pháp text của `TInstancedStruct` dễ gãy giữa các bản UE; khó debug |
| C. Giữ biến `Parts` BP cũ song song | Không cần code mới | Giữ trùng 2 mảng (đang gây rối ở `DA_Eva`); không dùng được base class |
**Khuyến nghị: A.** Tương thích ngược: biến `Parts` cũ được phép tồn tại nhưng pipeline không còn ghi.

### D2 — Groom chưa có Binding thì làm gì?
| Option | Ưu | Nhược |
| :-- | :-- | :-- |
| **A. Bỏ qua, không spawn + log rõ (khuyến nghị)** | Không bao giờ ra tóc lỗi | Người dùng quên tạo binding sẽ thấy "mất tóc" (nhưng có log/Debugger báo) |
| B. Vẫn gắn unbound + cảnh báo (hiện tại) | Luôn thấy tóc | Chính là bug tóc tụt/lơ lửng |
| C. Cờ `bAllowUnbound` trên item, mặc định `false` | Linh hoạt (tóc card tĩnh không cần binding) | Thêm 1 field vào `FForgityGroomPayload` |
**Khuyến nghị: A cho MVP, để ngỏ nâng lên C** nếu có tóc không cần binding.

### D3 — Nguồn dữ liệu dropdown Slot/Layer?
| Option | Ưu | Nhược |
| :-- | :-- | :-- |
| **A. Quét AssetRegistry gộp `UForgityCharacterLayerConfig::Layers` (khuyến nghị)** | Tự cập nhật theo đồ thực tế + giữ thứ tự layer chuẩn | Cần đọc tag/CDO của asset |
| B. Chỉ LayerConfig | Đơn giản | Slot không có nguồn → vẫn gõ tay |
| C. Hard-code list | Nhanh | Mất tính "thông minh" |
**Khuyến nghị: A.** Lưu ý Slot dùng `FName` (đã chốt) nên dropdown chỉ là gợi ý, vẫn cho nhập giá trị mới.

### D4 — Vị trí `UForgityOutfitPresetDataAsset`?
**Khuyến nghị:** nằm trong plugin (`Source/ForgityCharacter/Public/Data/`), vì cần dùng chung ở Runtime lẫn Editor/Debugger; asset instance lưu ở project `/Game/Forgity/Presets/`.

### D5 — `MasterAnimClass` lấy từ đâu khi import?
**Khuyến nghị:** thêm hằng `default_anim_blueprint` vào `contracts.yaml`/Constants (cùng chỗ với `DF_*`, master material); import ghi giá trị này nếu `DA` chưa có, **không ghi đè** nếu người dùng đã đổi tay.

---

## 4. Các Phase Triển Khai

### P0 — Quick fixes (rủi ro thấp)
1. `presets/export_scene.fbx/BlenderUE5_8.py`: `use_mesh_modifiers=False`, `use_armature_deform_only=False`. **Trước đó** kiểm tra `export_assets.py` đã apply các modifier cần thiết (DataTransfer normal ở cổ) — nếu chưa thì giữ `True` nhưng tách bước apply.
2. Ghi chú vận hành: bật `override_existing=True` 1 lượt sau mỗi lần đổi preset/ARKit/logic tách Head-Body, rồi tắt.
- **Nghiệm thu:** `{Char}_Head.fbx` import vào UE còn đủ 52 morph target; skeleton có `ik_*`.

### P1 — C++ `UForgityDataAssetEditorLibrary` + nối Python
**C++ (`ForgityCharacterEditor`)** — pattern y hệt `ForgityChaosClothEditorLibrary`:
- `ConfigureCharacterBaseDataAsset(DA, ArchetypeName, Skeleton, PhysicsAsset, AnimClass, HeadMesh, BodyMesh, bOverwrite)` → dựng `BaseParts`: `Head` (`bMergeIntoUnifiedMesh=false`), `Body` (`true`); skeleton fallback từ Body.
- `ConfigureWardrobeItemDataAsset(DA, ItemId, Archetype, SlotName, LayerName, Priority, Mesh, ClothAsset, FallbackMesh)` → dựng `Payload` (`FForgityDynamicClothPayload` nếu có `CA_*`, ngược lại `FForgityMergeableMeshPayload`).
- `ConfigureGroomItemDataAsset(DA, GroomAsset, TMap<SkeletalMesh, GroomBinding>, ...)` → **cộng dồn** vào `BindingsByTargetMesh`, không ghi đè binding nhân vật khác.
- Thêm vào `ForgityCharacterEditor.Build.cs` nếu cần module mới.

**Python:**
- `_ue_import_common.py`: bỏ nhánh ghi `Parts`; gọi helper theo `parent_class` của schema (đã có trong contract từ `inspect_game_contracts.py`).
- `import_hair_groom.py`: cuối quy trình tạo/cập nhật `DA_<HairId>` tại `/Game/Forgity/Shared/Hair/<HairId>/`.
- `import_wardrobe.py`: gọi `ConfigureWardrobeItemDataAsset`.
- **Nghiệm thu:** import lại Eva → `DA_Eva` có `BaseParts` (Head/Body), skeleton, PA, anim class; `DA_<Hair>` tự có và có binding của Eva; item đồ có `Payload` đúng loại.
- **Rủi ro:** tên property/enum thật trong BP reparent (`Payload` vs biến BP cũ trùng tên) — dọn biến trùng trong BP trước khi test.

### P2 — Plugin runtime
1. **Groom guard (D2-A):** trong `ForgityCharacterAssembler.cpp`, nếu `!ResolvedBinding` → không spawn `UGroomComponent`, ghi log + đưa vào `FForgityDebugPartSummary` trạng thái "skipped: no binding".
2. **`UForgityOutfitPresetDataAsset`:** `BaseCharacter`, `EquippedItems`, `LayerOverrides`; hàm `ToRecipe()` tạo `FForgityCharacterSpecRecipe`.
3. **Đổi nhân vật runtime:** viết test PIE đổi `DA_Mandy` ↔ `DA_Eva` bằng `AssembleCharacterFromObjectsAsync`; xác nhận dọn dẹp Head/Groom/Cloth cũ, đổi Skeleton/PA/AnimClass và pose offset. *(Mới là kỳ vọng từ đọc code — cần test thật; nếu lỗi thì ghi lại và vá ở đây.)*
- **Nghiệm thu:** nhân vật chưa có binding → không có tóc lỗi, log rõ; đổi nhân vật live không leak component (kiểm tra bằng Outliner/`stat`).

### P3 — Nâng cấp `SForgityCharacterDebugger`
- Dropdown Slot/Layer tự quét (D3-A), giữ ô nhập tay như fallback.
- ComboBox chọn nhân vật + hot-swap.
- Danh sách đồ nhóm theo nhân vật (theo `CompatibleArchetype`/thư mục), checkbox `Show All Characters`.
- Mục **Groom** riêng, hiển thị badge "có binding / thiếu binding" cho nhân vật đang chọn, chặn equip nếu thiếu.
- Nút `Save Preset` / `Load Preset` (dùng `UForgityOutfitPresetDataAsset`).
- **Nghiệm thu:** thao tác hoàn chỉnh mà không phải gõ chữ; lưu rồi nạp lại preset ra đúng combo.

### P4 — Auto-bake LayerProxy khi import đồ
- Xác minh API thật của `ForgityLayerProxyBakerLibrary` (đọc header trước, **chưa kiểm chứng chữ ký hàm**).
- `import_wardrobe.py`: sau khi import `SKM` (và `RigidFallbackMesh` của Chaos Cloth) gọi bake, bỏ qua nếu đã có `UForgityLayerProxyUserData`, có cờ ghi đè.
- **Nghiệm thu:** import đồ mới → culling xuyên lớp hoạt động ngay trong Debugger mà không bấm bake tay.

### P5 — Hồi quy
- Chạy full pipeline **2 lần** trên 2 nhân vật (Mandy, Eva) + ít nhất 1 đồ Chaos Cloth đạt ngân sách và 1 đồ bị hạ xuống SkeletalMesh.
- Kiểm: DA được dựng đủ, ARKit còn nguyên, không còn `facs_cbs_*`, giày không lơ lửng, tóc bám đầu, đổi nhân vật live OK.

---

## 5. Thứ Tự & Phụ Thuộc

`P0` → `P1` → (`P2` ∥ `P4`) → `P3` → `P5`
- `P3` phụ thuộc `P2` (preset DA + Groom guard).
- Mỗi phase có **review gate**: build UBT (`DazComparisonEditor Win64 Development`, kiểm tra không có `UnrealEditor` đang chạy), `py_compile` các script đã sửa, rồi mới sang phase kế.

## 6. Rủi Ro Chính
- `TInstancedStruct` qua C++ helper phải test với BP thật đã reparent (biến trùng tên cũ có thể che field base class).
- Dọn `Parts` cũ trong `PDA_CharacterProfile` là thao tác tay 1 lần trong Editor (không tự động được).
- Hot-swap nhân vật có thể lộ rò rỉ tài nguyên (Groom/Cloth) — cần test `stat` và log.
