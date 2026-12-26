# Kế Hoạch Kỹ Thuật — BL-061: Tái Cấu Trúc Pipeline DAZ-to-Unreal (Asset Central, Per-Group Bake, Gỡ Body Mask & Luồng Hair Groom)

- **Mã Backlog:** `BL-061`
- **Ngày tạo:** `2026-12-16`
- **Trạng thái:** `Pending` (Sẵn sàng bàn giao triển khai)
- **Không gian làm việc mục tiêu:** `D:\Games\Forgity Workspace\Local Daz To Unreal\`
- **Quy tắc bắt buộc:** Đọc [AGENTS.md](file:///d:/FullStack/Automation/AGENTS.md) và [runner.md](file:///d:/FullStack/Automation/.agents/rules/runner.md). Toàn bộ script nghiệp vụ nằm trong `D:\Games\Forgity Workspace\Local Daz To Unreal\pipeline-scripts\` (tuyệt đối không đặt vào `d:\FullStack\Automation\`), mỗi script **100% self-contained** (không import chéo script nội bộ).

---

## 1. Mục Tiêu & Các Quyết Định Kiến Trúc Đã Chốt

| Hạng mục | Quyết định đã chốt với User | Lý do |
| :--- | :--- | :--- |
| **Cấu trúc Asset Central** | **Option 1A (Lai thực tế cho Genesis 9):**<br/>- `Shared/Hair/<HairID>/`: dùng chung 100% (`.abc` + `_Cap.fbx` + `meta.json`, nhờ UE5 `Groom Binding` tự uốn khớp đầu).<br/>- `Shared/Outfits/<OutfitID>/textures/`: dùng chung 100% Texture đồ.<br/>- `Characters/<CharName>/`: giữ riêng `_Head.fbx`, `_Body.fbx`, `textures/` và `outfits/{char}_{outfit}.fbx` (ôm đúng vóc dáng riêng từng nhân vật). | Không nhân bản Groom & Outfit Textures; giữ nguyên convention `{char}_{outfit}` không bị xuyên/hở đồ giữa các nhân vật khác dáng; cờ `Skip / Override` sạch gọn. |
| **Độ phân giải Bake (`bake_mesh.py`)** | **Option 2A (Map + Opinionated Default):** Dùng `resolution_map: Dict[str, int]` mặc định `{"Head": 4096, "Body": 4096, "Nails": 512}` (fallback `resolution=4096`). Khi `import_character.py` nhập vào UE5 tự động đặt `Maximum Texture Size = 2048` cho `Body` (giữ 4K cho `Head`, 512 cho `Nails`). | User "mì ăn liền" không cần cấu hình tay; linh hoạt mở rộng nhóm mới; giảm ~600–800 MB VRAM khi dev nhưng vẫn giữ bản nguồn 4K cho Body. |
| **Tách Mesh `Head` & `Body`** | **1 quy chuẩn mặc định duy nhất:** Tách riêng `SKM_Head` (mặt + mắt + răng + lông mi + Facial Morphs) và `SKM_Body` (thân + móng) cho cả Hero lẫn NPC, kèm khóa Custom Normals vòng cổ chống Neck Seam. | Bảo toàn 100% Facial Morphs khi `ForgityWardrobe` chạy Bitmask/Merge trên Body; `Groom Binding` chỉ bind vào `SKM_Head` (nhẹ gấp 3 lần, không dính nhầm vai); NPC tái sử dụng được Body. |
| **Body Mask (`generate_body_mask.py`)** | **Gỡ khỏi pipeline Blender** (`daz_to_blender` & `daz_clothes_to_blender`). | Sẽ chuyển sang chiến thuật **Import-Time Auto Bitmask** trong C++ Plugin `ForgityWardrobe` (Out-of-Scope của plan này, làm ở sprint kế tiếp). |
| **Luồng Hair (DAZ → UE5)** | **Bỏ convert Hair Cards trong Blender** → xuất trực tiếp **Alembic `.abc`** (từ Diffeomorphic `CURVES` với `Viewport Amount = 1.0`) + **`Cap-1` FBX** vào `Shared/Hair/<HairID>/`. UE5 dùng **Groom Dataflow Template (`DF_HairCards_Hero`)** để sinh Cards LOD 1/2 + `Groom Binding` riêng theo từng nhân vật. | UE5 Hair Card Generator + Groom Strands vượt trội hoàn toàn so với script Hair Card tự viết trong Blender. |
| **Dọn dẹp script cũ** | **Xóa** các script thử nghiệm Hair Card cũ trong Blender: `bake_master_hair_atlas.py`, `generate_hair_atlas.py`, `hair_bishop_pca_ue5.py` (và `presets/hair_atlas/`). | Giữ workspace gọn sạch, tránh nhầm lẫn khi ingest scripts. |

---

## 2. Phạm Vi (In-Scope / Out-of-Scope)

### In-Scope
1. Dọn dẹp 3 script thử nghiệm Hair Card cũ + sửa lỗi `preset_path` cũ đang trỏ nhầm về `D:/FullStack/Automation/...`.
2. Cập nhật `contracts.yaml` và các component YAML sang cấu trúc **Asset Central** (`Shared/Outfits/`, `Shared/Hair/`, `Shared/Textures/` vs `Characters/<CharName>/`) kèm cờ **`override_existing`** (`false` mặc định = bỏ qua nếu asset đã tồn tại).
3. Gỡ node `generate_body_mask` khỏi `daz_to_blender.component.yaml` và `daz_clothes_to_blender.component.yaml`.
4. Nâng cấp `bake_mesh.py` hỗ trợ **`resolution_map: Dict[str, int]`** (mặc định `{"Head": 4096, "Body": 4096, "Nails": 512}`), chuẩn hóa **1 flow duy nhất tách riêng `SKM_Head` + `SKM_Body`** (chống Neck Seam bằng Custom Normals), và cập nhật `import_character.py` nhập cặp Head/Body chung Skeleton + tự set `MaxTextureSize = 2048` cho texture `Body`.
5. Tách luồng xuất Hair Groom (`.abc` + `Cap-1` FBX) bên Blender (tắt ép `CURVES → ribbon mesh` trong `prepare_wardrobe.py`).
6. Viết/cập nhật script Unreal Python (`import_hair_groom.py` hoặc mở rộng `import_wardrobe.py`) để tự động hóa: Import `.abc` → gắn `DF_HairCards_Hero` → Evaluate → set `HairGroupsLOD` + `HairGroupsPhysics` + `Material` + `Preserve Area` trên Coverage texture → tạo `Groom Binding` cho nhân vật.

### Out-of-Scope
- Viết C++ Plugin `Plugins/ForgityWardrobe` (Polymorphic `SKM + Groom + ChaosCloth + Composite`, Import-Time Auto Bitmask cắt da, Optional `FSkeletalMeshMerge`, và `bSyncMorphTargets` cho món rời cần ăn theo biểu cảm/hình thể). Sẽ tách thành plan riêng sau khi hoàn tất plan này.
- Thay đổi kiến trúc Backend/Frontend của repo hạ tầng `d:\FullStack\Automation\`.

---

## 3. Kế Hoạch Thực Hiện Theo Từng Phase

### Phase 1: Dọn Dẹp Workspace & Sửa Đường Dẫn Cũ
**Mục tiêu:** Loại bỏ rác thử nghiệm cũ và sửa toàn bộ `preset_path` còn trỏ về repo hạ tầng cũ.

- **Tác vụ:**
  1. Xóa các file không còn dùng trong `D:\Games\Forgity Workspace\Local Daz To Unreal\pipeline-scripts\`:
     - `blender/bake_master_hair_atlas.py`
     - `blender/generate_hair_atlas.py`
     - `blender/hair_bishop_pca_ue5.py`
     - Thư mục `presets/hair_atlas/` (nếu không còn script nào tham chiếu).
  2. Kiểm tra và sửa toàn bộ `preset_path` từ `D:/FullStack/Automation/pipeline-scripts/presets/...` thành `D:/Games/Forgity Workspace/Local Daz To Unreal/pipeline-scripts/presets/...` trong:
     - `pipelines/components/daz_to_blender.component.yaml`
     - `pipelines/components/daz_clothes_to_blender.component.yaml`
     - Kiểm tra `rg "FullStack/Automation" "D:\Games\Forgity Workspace\Local Daz To Unreal"` để chắc chắn không còn đường dẫn cũ nào sót lại.
- **Verification Gate 1:** `rg "FullStack/Automation|hair_bishop_pca|bake_master_hair_atlas|generate_hair_atlas"` trong thư mục workspace trả về 0 kết quả.

---

### Phase 2: Asset Central Layout (`contracts.yaml`) & Gỡ `generate_body_mask`
**Mục tiêu:** Tổ chức lại đường dẫn xuất theo chuẩn Asset Central và loại bỏ bước sinh Body Mask thừa ở Blender.

- **Cấu trúc Staging trên đĩa (`BLENDER_FOLDER = D:/Games/Projects/MyGame`):**
  ```text
  D:/Games/Projects/MyGame/
  ├── Shared/
  │   ├── Hair/{hair-name}/
  │   │   ├── {hair-name}.abc            ← Dùng chung 100% (WYSIWYG)
  │   │   ├── {hair-name}_Cap.fbx        ← Hair Cap lót da đầu (nếu có)
  │   │   └── meta.json
  │   ├── Outfits/{outfit-name}/
  │   │   └── textures/                  ← Dùng chung Texture bake (Roxy & Mandy xài chung)
  │   └── Textures/                      ← Texture dùng chung thật sự (detail/LUT/noise)
  └── Characters/{character-name}/
      ├── {character-name}.blend
      ├── {character-name}_Head.fbx      ← Đầu + Mắt + Răng + Lông mi + Facial Morphs
      ├── {character-name}_Body.fbx      ← Thân + Móng (dùng cho Bitmask/Merge)
      ├── textures/                      ← Head 4K, Body 4K (UE Max 2K), Nails 512
      ├── outfits/
      │   └── {char}_{outfit}.fbx        ← FBX giữ riêng theo vóc dáng từng nhân vật
      └── manifest.json
  ```
- **Tác vụ:**
  1. Cập nhật `D:\Games\Forgity Workspace\Local Daz To Unreal\contracts.yaml`:
     - Giữ `OUTFIT_FOLDER` gắn theo nhân vật (`${CHARACTER_FOLDER}/outfits/{outfit-name}` hoặc `${CHARACTER_FOLDER}/outfits`) và `OUTFIT_FULLPATH` theo convention `{character-name}_{outfit-name}`.
     - Đổi **`OUTFIT_TEXTURES`** → `${BLENDER_FOLDER}/Shared/Outfits/{outfit-name}/textures` (dùng chung texture đồ!).
     - Thêm mới: `SHARED_HAIR_FOLDER` (`${BLENDER_FOLDER}/Shared/Hair/{hair-name}`), `SHARED_TEXTURES` (`${BLENDER_FOLDER}/Shared/Textures`), `HAIR_DATAFLOW_TEMPLATE` (Unreal path tới `DF_HairCards_Hero`).
  2. Gỡ node `generate_body_mask` và các edge `mask_map` liên quan khỏi:
     - `pipelines/components/daz_to_blender.component.yaml` (nối thẳng `prepare_wardrobe.exec_out` → `save_scene.exec_in`)
     - `pipelines/components/daz_clothes_to_blender.component.yaml` (nối thẳng `prepare_wardrobe.exec_out` → `save_scene.exec_in`)
     - Kiểm tra `export_fbx.py` đảm bảo `mask_map` là tham số optional mặc định `None`/`""` không gây lỗi khi không truyền.
  3. Bổ sung cơ chế cờ **`override_existing: bool = False`** cho luồng Shared Outfits & Shared Hair:
     - Nếu thư mục đích đã có file đầu ra chính (`.fbx` hoặc `.abc` + `meta.json`) và `override_existing == False` → log `[SKIP] Reuse existing shared asset` và trả về đường dẫn đã tồn tại ngay lập tức.
- **Verification Gate 2:** Chạy dry-run / unit test kiểm tra các component YAML parse hợp lệ, không còn edge đứt, và cờ `override_existing=False` skip đúng khi file đích đã tồn tại.

---

### Phase 3: Per-Group Bake Map (`resolution_map`) & Quy Chuẩn Tách `SKM_Head` / `SKM_Body`
**Mục tiêu:** Áp dụng triết lý *Opinionated Default ("mì ăn liền")*: tự động bake tối ưu theo từng nhóm bằng `resolution_map`, đồng thời chuẩn hóa 1 luồng duy nhất tách riêng `SKM_Head` và `SKM_Body` (cho cả Hero lẫn NPC) chống Neck Seam 100%.

- **Tác vụ:**
  1. **Đơn giản hóa & nâng cấp `pipeline-scripts/blender/bake_mesh.py` dùng `resolution_map`:**
     - **Bỏ rẽ nhánh phức tạp (`body_only` / `all_in_one`):** Chuẩn hóa về **1 luồng bake duy nhất** tách `Head` + `Body` + `Nails` (giữ `Eyes / Lashes / Mouth / Teeth` nguyên bản ở `preserved_slots`). *(Nếu còn caller cũ truyền `bake_mode`, chấp nhận qua `**kwargs` bỏ qua để không vỡ tương thích, nhưng bỏ hẳn khỏi UI pin chính cho gọn.)*
     - Giữ `resolution: int = 4096` làm fallback mặc định.
     - Thêm tham số:
       ```python
       resolution_map: Optional[Dict[str, int]] = None  # Default nội bộ: {"Head": 4096, "Body": 4096, "Nails": 512}
       ```
       *(Ghi rõ ví dụ JSON trong docstring để Forgity Canvas hiển thị hint/placeholder rõ ràng; nếu `resolution_map` là `None`/rỗng thì tự động dùng `{"Head": 4096, "Body": 4096, "Nails": 512}`, nhóm nào không có trong map thì fallback về `resolution`.)*
     - Trong vòng lặp bake & `pack_orm_texture()`: tra đúng độ phân giải theo tên nhóm (`grp_res = resolved_map.get(grp["name"], resolution)`).
  2. **Chuẩn hóa tách riêng Mesh `Head` & `Body` (chống Neck Seam) trong bước Export (`export_fbx.py` hoặc bước tách ngay trước export):**
     - Duy trì **1 flow mặc định duy nhất** cho mọi nhân vật (Hero & NPC):
       - **`{character-name}_Head.fbx`:** Gồm các polygon thuộc vùng `Head` (Head, Face, Ear, Lip, Neck trên đường cắt) + **gộp chung các mesh phụ đi theo đầu (`Eyebrows`, `Eyelashes`, `Eyes`, `Mouth/Teeth`, `Tear`)** (giữ nguyên ở `preserved_slots`, không bake đè) + giữ nguyên toàn bộ **Facial Morph Targets (Shape Keys)** và `root` Armature → khớp 100% biểu cảm nhướng mày & nháy mắt mà không cần sync morph runtime.
       - **`{character-name}_Body.fbx`:** Gồm các polygon phần thân còn lại (`Body`, `Torso`, `Arms`, `Legs`, `Nails`) + `root` Armature (không cần gánh Facial Morphs; mọi `Body Hair` dạng GeoShell đã được flatten/bake thẳng vào texture `Body`).
     - **Bắt buộc chống Neck Seam (2 bước tự động):**
       1. Trước khi tách lưới nguyên bản, giữ 1 bản reference tạm → sau khi tách `Head` và `Body`, chạy **Data Transfer (`Face Corner Data → Custom Normals`, chế độ `Nearest Corner and Best Matching Face Normal`)** từ mesh gốc sang cả `Head` và `Body` rồi Apply để pháp tuyến 2 mép cổ trùng khít 100%.
       2. Không chạy thao tác nào làm lệch tọa độ đỉnh hoặc Skin Weights trên vòng cắt cổ của cả 2 mesh.
  3. **Nâng cấp `pipeline-scripts/unreal/import_character.py`:**
     - Import cặp `{character-name}_Head.fbx` → `SKM_{Char}_Head` và `{character-name}_Body.fbx` → `SKM_{Char}_Body` dùng **chung 1 Skeleton (`SK_Genesis9` / `root`)**.
     - Sau khi import texture nhân vật: tự động set `max_texture_size = 2048` cho các texture thuộc nhóm **Body** (khớp tên `Body`, `Arms`, `Legs`, `Torso`, `Limb`), giữ nguyên `4096` cho **Head/Face**, và `512` cho **Nails/Mouth**.
- **Verification Gate 3:**
  - Chạy `bake_mesh.py` + export trên 1 file `.blend` nhân vật mẫu (`Roxy` hoặc `Mandy`) bằng Blender 5.2.0 LTS:
    - Xác nhận ảnh xuất ra đúng kích thước: `Head = 4096×4096`, `Body = 4096×4096`, `Nails = 512×512`.
    - Xác nhận sinh đủ 2 file `{Char}_Head.fbx` và `{Char}_Body.fbx`, vòng đỉnh cổ có Custom Normals trùng khớp và không bị rách/hở khi xoay xương cổ.
    - Xác nhận unit test trong `pipeline-scripts/tests/test_blender_streamline.py` pass 100%.

---

### Phase 4: Unified Exporter `export_assets.py` (FBX + Hair Groom `.abc` & `Cap-1`)
**Mục tiêu:** Gộp xuất `.fbx` (Character Head/Body, Outfits `{char}_{outfit}.fbx`, Hair Cap) và `.abc` (Hair Groom WYSIWYG) vào **1 script `export_assets.py` duy nhất** cho gọn graph và thống nhất đầu ra `manifest`.

- **Tác vụ:**
  1. Cập nhật `pipeline-scripts/blender/prepare_wardrobe.py` & `daz_clothes_to_blender.component.yaml`:
     - Đổi `convert_hair_curves: false` mặc định (không tự ý biến `CURVES` thành polygon ribbon mesh nữa).
     - Không gộp (join) `Cap-1` vào mesh tóc `CURVES`.
     - Khi bake texture cho Outfit, kiểm tra `Shared/Outfits/{outfit-name}/textures/` đã có chưa (`override_existing=False` → skip bake lại texture, tái sử dụng ngay!).
  2. Tạo script self-contained **`pipeline-scripts/blender/export_assets.py`** (thay thế việc tách rời `export_fbx.py` và `export_hair_groom.py`), chia 3 hàm nội bộ rõ ràng:
     - `_export_character_head_body()`: Tách & khóa Custom Normals vòng cổ chống Neck Seam → xuất `Characters/{char}/{char}_Head.fbx` + `{char}_Body.fbx`.
     - `_export_outfit_fbx()`: Xuất `Characters/{char}/outfits/{char}_{outfit}.fbx` (gắn `root` Armature, giữ convention `{char}_{outfit}`) kèm `meta.json` được **làm giàu metadata đón đầu Polymorphism**:
       - `asset_format`: `"fbx"`
       - `has_dforce`: `true/false` (tận dụng `dforce_duf_parser.py` nếu có `.duf`)
       - `recommended_render_type`: `"ChaosCloth"` (nếu `has_dforce=true` hoặc thuộc nhóm váy dài/áo choàng/khăn) hoặc `"SkeletalMesh"`.
     - `_export_hair_abc()`: Chỉ áp dụng cho `CURVES` tóc trên đầu (lọc bỏ từ khóa `lash / brow / fuzz / body_hair`). Kiểm tra `Shared/Hair/{hair}/{hair}.abc` + `override_existing`:
       - Nếu đã có & `override_existing == False` → skip và trả về path đã có.
       - Nếu chưa có hoặc `override_existing == True` → ép `Viewport Amount = 1.0` trên `Duplicate Hair Curves` (WYSIWYG), xuất Alembic `.abc` (`curves_as_mesh=False`, `export_hair=True`, `evaluation_mode='VIEWPORT'`), và nếu có `Cap-1` (< 5000 polys, material chứa `cap`) xuất kèm `{hair}_Cap.fbx`.
       - **Làm giàu `Shared/Hair/{hair}/meta.json`** bằng trích xuất tự động (thuần NumPy `< 0.1s`):
         - `asset_format`: `"groom_abc"`, `recommended_render_type`: `"Groom"`
         - `shading`: `root_color_linear`, `tip_color_linear` (median 25% vùng gốc/ngọn trên diffuse texture tóc gốc nhân với màu tint nếu có, hoặc fallback từ Hair BSDF / `Cap-1`), `roughness` (clamp `0.25–0.55`).
         - `avg_length_cm`, `length_class` (`short` < 15cm / `medium` 15–35cm / `long` > 35cm), và `physics_preset` (`bend_stiffness`: `0.25` / `0.12` / `0.06`, `air_drag`: `0.12`).
     - Đầu ra thống nhất: `exported_files`, `exported_hair_abc`, `exported_manifest`.
- **Verification Gate 4:** Chạy headless `export_assets.py` trên `D:\Games\Projects\Test\Roxy.blend` và `D:\Games\Projects\Test\Mandy.blend` bằng Blender 5.2.0 LTS → xác nhận sinh đủ `{Char}_Head.fbx`, `{Char}_Body.fbx`, `{Char}_{Outfit}.fbx`, `Shared/Hair/{Hair}/{Hair}.abc` + `_Cap.fbx` + `meta.json`, và chạy lại lần 2 với `override_existing=False` skip Hair/Shared Textures trong < 1s.

---

### Phase 5: Tự Động Hóa Groom Dataflow + Binding Bên Unreal (`pipeline-scripts/unreal/`)
**Mục tiêu:** Tự động hóa toàn bộ quy trình nhập `.abc` vào UE5 theo cấu trúc Asset Central (`Content/Forgity/Shared/Hair/<HairID>/`) và tạo `Groom Binding` riêng cho từng nhân vật (`Characters/Genesis9/<CharName>/Bindings/`).

- **Tiền đề (User đã hoàn tất ở Phase 1 thủ công):**
  - Đã có Dataflow Template dùng chung (`DF_HairCards_Hero`) và Master Material (`M_Hair_Strands` đã cân khớp màu Strands ↔ Cards).
- **Tác vụ:**
  1. Tạo script `pipeline-scripts/unreal/import_hair_groom.py` (tích hợp được vào `fbx_to_unreal.component.yaml` hoặc node riêng):
     - Input: `hair_abc_path`, `cap_fbx_path`, `hair_id`, `character_name`, `target_skm_path`, `dataflow_template_path`, `hair_master_material_path`, `override_existing: bool = False`.
     - **Bước 1 (Shared Groom — hỗ trợ Skip/Override):**
       - Đường dẫn UE5 đích: `/Game/Forgity/Shared/Hair/{hair_id}/GR_{hair_id}`.
       - Nếu đã tồn tại và `override_existing == False` → **Skip** toàn bộ bước Import & Dataflow Evaluate!
       - Nếu chưa có hoặc `override_existing == True`:
         1. Import `.abc` → `GR_{hair_id}`.
         2. Gán `DF_HairCards_Hero` và kích hoạt Evaluate để tự sinh Cards LOD 1 / LOD 2 + Atlas.
         3. Cấu hình tự động `HairGroupsLOD`:
            - `LODMode = Default`
            - `LOD 0`: `ScreenSize = 1.0`, `GeometryType = Strands`, `Simulation = Auto`
            - `LOD 1`: `ScreenSize = 0.10`, `GeometryType = Cards`, `Simulation = Auto`
            - `LOD 2`: `ScreenSize = 0.05`, `GeometryType = Cards`, `Simulation = Disable`
         4. Cấu hình tự động `HairGroupsPhysics` (nhẹ cho RTX 3050): `SubSteps = 3`, `IterationCount = 3`, `StrandsSize = Size8`, `ProjectBend = False`, đọc `BendStiffness` & `AirDrag` từ `meta.json -> physics_preset` (fallback `0.06` / `0.12`).
         5. Tạo/gán `MI_{hair_id}` kế thừa `M_Hair_Strands` và **tự động điền `RootColor`, `TipColor`, `Roughness` từ `meta.json -> shading`**; bật **`Preserve Area`** (Alpha Coverage) trên texture `Coverage` (`_TS1`) của Cards để chống mất sợi khi zoom xa mà không cần DitherTemporalAA.
         6. Nếu có `cap_fbx_path`: import `SKM_{hair_id}_Cap` vào cùng folder `/Game/Forgity/Shared/Hair/{hair_id}/`.
     - **Bước 2 (Per-Character Groom Binding — luôn chạy nếu chưa có):**
       - Kiểm tra `/Game/Forgity/Characters/Genesis9/{character_name}/Bindings/GRB_{hair_id}_{character_name}`.
       - Nếu chưa có → tự động tạo `GroomBindingAsset` gắn `GR_{hair_id}` trực tiếp vào **`SKM_{character_name}_Head`** (nhẹ hơn 3 lần và không bao giờ dính nhầm gốc tóc vào vai/áo).
  2. Cập nhật `Config/DefaultScalability.ini` (hướng dẫn/mẫu) với cờ Strategy Profile:
     - `EffectsQuality@1..2`: `r.HairStrands.UseCardsInsteadOfStrands=1`
     - `EffectsQuality@3`: `r.HairStrands.UseCardsInsteadOfStrands=0`
- **Verification Gate 5:**
  - Chạy script trên `Roxy` (tạo mới `Shared/Hair/Sporty_Ponytail/` + `Bindings/GRB_Sporty_Ponytail_Roxy`).
  - Chạy tiếp trên `Mandy` dùng chung tóc `Sporty_Ponytail` với `override_existing=False` → xác nhận **skip bước Groom/Dataflow** và chỉ tạo `GRB_Sporty_Ponytail_Mandy` trong vài giây.

---

## 4. Hướng Dẫn Bàn Giao Cho Phiên Làm Việc Mới (Hydrogen)

Khi mở cuộc trò chuyện mới, bạn chỉ cần gửi lệnh:
> *"Thực hiện kế hoạch [2026-12-16-bl-061-daz-pipeline-asset-centralization-and-groom-hair-flow.md](file:///d:/FullStack/Automation/.agents/plans/2026-12-16-bl-061-daz-pipeline-asset-centralization-and-groom-hair-flow.md) từ Phase 1 đến Phase 5, dừng review sau mỗi Phase."*
