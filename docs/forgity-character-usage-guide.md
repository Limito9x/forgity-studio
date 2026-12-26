# ForgityCharacter (V1.1) — Practical Usage Guide

> **Plugin Location:** `D:\Games\UnrealEngine\Projects\DazComparison\Plugins\ForgityCharacter\`  
> **Architecture:** Struct-First + `UInterface` + `UAssetUserData` + Layer-as-a-Group + Base-Body-Anchored Culling/Push

---

## 1. Setup with Existing Project Assets (`UInterface`)

You do **not** need to duplicate your inventory into plugin-specific `DataAsset`s.

1. **Character Profile (`PDA_CharacterProfile`):**
   - Implement `IForgityCharacterBaseInterface` (`Class Settings -> Implemented Interfaces -> Add -> ForgityCharacterBaseInterface`).
   - Override `ToCharacterBaseSpec`:
     - Build `FForgityBasePartSpec` entries using `Make Base Part Spec From Mesh` (or `Make Mergeable Mesh Payload`).
     - Set `bMergeIntoUnifiedMesh = false` on parts that use Groom `BindingAsset`s (e.g., `Head`), and `true` on `Body`.
     - Assign `MasterSkeleton`, `MasterPhysicsAsset`, and `MasterAnimClass` in `Make Forgity Character Base Spec`.

2. **Wardrobe Item (`PDA_WardrobeItem`):**
   - Implement `IForgityModularItemInterface`.
   - Override `ToModularItemSpec`:
     - Use `FName` directly for `SlotName` and `LayerName` (no GameplayTag registration required).
     - `ItemId` is optional (`None` automatically falls back to `Mesh->GetFName()`).
     - Connect `ItemMesh` into `Make Mergeable Mesh Payload` (accepts `Soft Object Reference`).

3. **Layer Config (`UForgityCharacterLayerConfig`):**
   - Create one `ForgityCharacterLayerConfig` DataAsset (e.g., `DA_CharacterConfig`) defining your ordered layers from inner to outer:
     - `Underwear` -> `Innerwear` -> `Main` -> `Outerwear` -> `Over` (and `Hair` if needed).
     - Set `IntraLayerPolicy` (`CullByPriority` or `PushByPriority`) and `ClearanceCm` (e.g., `0.15`–`0.25` cm).

---

## 2. Batch Baking (`UForgityLayerProxyUserData`)

Baked culling bitmasks and relief heights are stored directly inside each `USkeletalMesh` via `UForgityLayerProxyUserData`.

- **From Content Browser (Recommended):**
  1. Select any number of `SKM_*` or `PDA_WardrobeItem` assets.
  2. Right-click -> **Forgity Character -> Bake Layer Proxy To Mesh...**
  3. Pick your `BaseSource` (e.g., `DA_Mandy` or base `SKM_*`) and click **Bake Now**.
  - The baker automatically enables `Allow CPU Access` on all LODs, skips already-baked meshes (unless `Force Rebake` is checked), and auto-saves modified packages.

- **From Slate Debugger or Python/BP:**
  - Open **Tools -> Forgity Character Debugger**, set `Bake BaseSource`, enter `/Game/...`, and click **Bake All in Folder**.
  - Or call `UForgityLayerProxyBakerLibrary::BakeFolderToUserData` / `BakeObjectsBatchToUserData`.

---

## 3. Runtime Assembly, Equipping & Tuck-In Overrides

### A. Blueprint Entry Point
Use **`Assemble Character From Objects Async`** (non-blocking) or **`Assemble Character From Objects Sync`**:
- `BaseSource`: `DA_Mandy` (`PDA_CharacterProfile`).
- `LayerConfig`: `DA_CharacterConfig`.
- `ItemSources`: Array of `PDA_WardrobeItem` objects.
- `ExtraItems`: Optional array of `FForgityModularItemSpec` (useful for attaching ad-hoc Groom/Cloth/SocketProps without creating a DataAsset).
- `LayerOverrides`: Optional per-item overrides (e.g., **tucking a shirt into pants**):
  - Set `ItemId` to the shirt's `ItemId` (or mesh name), `LayerNameOverride = "Innerwear"` (or lower `IntraLayerPriorityOverride` inside `"Main"` with `PushByPriority` / `CullByPriority`).

### B. Runtime Swapping (Equip / Unequip)
To change clothes at runtime, update your character's `ItemSources` array (add/remove/replace) and call **`Assemble Character From Objects Async`** again on the same `TargetComponent`.
- In-flight older async requests targeting the same `USkeletalMeshComponent` are automatically cancelled/superseded.
- Previously created transient `MergedMesh` and `DynamicAttachments` are automatically cleaned up.

### C. Hero vs. NPC Quality Profiles (`FForgityAssemblyProfile`)
- **Hero Profile:** `bPreserveMorphTargets = true`, `bCullHiddenGeometry = true`, `bEnableLayerPush = true`, `bAllowDynamicAttachments = true`, `MinLODIndex = 0`.
- **Distant NPC / Crowd Profile:** `bPreserveMorphTargets = false`, `bAllowDynamicAttachments = false` (automatically uses `FallbackCardMesh` for Groom and `RigidFallbackMesh` for Chaos Cloth), `MinLODIndex = 1` or `2`.

---

## 4. Runtime Material Instance Dynamic (MID) & Section Visibility

`AssembleCharacter*` returns `FForgityAssembledCharacterHandle`:

- **Tint / Edit Material Parameters (`MID`):**
  1. Look up `Handle.MergedPartBindings.Find(PartKey)` (where `PartKey` is `ItemId` or `PartName`).
  2. Iterate `DynamicMaterials` and call `SetVectorParameterValue` / `SetScalarParameterValue` (e.g., `TintColor`, `RoughnessScale`, `DirtAmount`).
- **Hide/Show Individual Parts (`SetPartVisible`):**
  - Call `UForgityCharacterAssembler::SetPartVisible(TargetComponent, Handle, PartKey, bVisible)` to toggle merged material sections or dynamic attachments (e.g., temporarily hiding a helmet or jacket without re-merging).

---

## 5. Physics & Groom Notes

- Keep **one** `MasterPhysicsAsset` per `USkeleton` containing capsules for head, neck, shoulders, torso, and limbs.
- Unmerged `BaseParts` (e.g., `Head` with `bMergeIntoUnifiedMesh = false`) automatically receive `MasterPhysicsAsset` with `NoCollision` so Groom simulation reads the full body capsules without duplicating ragdoll/hit queries.
- `UChaosClothComponent` attachments automatically receive `AddCollisionSource(TargetComponent, MasterPhysicsAsset)`.

---

## 6. Using the Slate Debugger

Open **Tools -> Forgity Character Debugger** while in Editor or PIE:
- **Top Bar:** Click **Refresh** to bind to the selected actor (or active PIE Forgity character), toggle `Cull` / `Push` / `Morph` / `Dynamic`, and click **Rebuild** to measure live timing.
- **Left Column:** Scan any `/Game/...` folder to see `[Baked]` / `[Unbaked]` status, click **Equip / Unequip** to test combinations live, or **Bake** / **Bake All in Folder**.
- **Right Column:** Inspect per-phase timings (`Solve / Merge / Morph / Commit`), per-layer triangle cull & vertex push counts, toggle part visibility checkboxes, test **Random Tint / Reset** on MIDs, drag **MorphTarget** sliders, and inspect **PoseOffsets**.
