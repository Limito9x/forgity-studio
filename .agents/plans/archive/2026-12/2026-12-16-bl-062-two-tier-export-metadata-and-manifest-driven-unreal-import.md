# Kế Hoạch Kỹ Thuật — BL-062: Hợp Nhất 1 Nhánh `daz_to_blender`, Metadata 2 Tầng & Luồng Import Unreal Theo Manifest

- **Mã Backlog:** `BL-062`
- **Ngày tạo:** `2026-12-16`
- **Trạng thái:** `Pending` (Kế tiếp `BL-061`)
- **Không gian làm việc mục tiêu:** `D:\Games\Forgity Workspace\Local Daz To Unreal\`
- **Quy tắc bắt buộc:** Đọc [AGENTS.md](file:///d:/FullStack/Automation/AGENTS.md) và [runner.md](file:///d:/FullStack/Automation/.agents/rules/runner.md). Toàn bộ script nghiệp vụ nằm trong `D:\Games\Forgity Workspace\Local Daz To Unreal\pipeline-scripts\` và **100% self-contained** (không import chéo script nội bộ).

---

## 1. Bối Cảnh & Mục Tiêu

Sau `BL-061`, các mảnh ghép (`export_assets.py`, `import_hair_groom.py`, `import_to_unreal_component_yaml.component.yaml`) đã tồn tại nhưng còn 3 khoảng hở kết nối:
1. Nhánh Blender vẫn xuất mảng đường dẫn rời (`fbx_files`, `abc_files`, `cap_files`), khiến đồ thị `import_to_unreal` phải nối nhiều dây rời (hiện tại `import_hair_groom` trong `import_to_unreal_component_yaml.component.yaml` chưa có data edge đầu vào, và `start` chưa nối data vào `classify_character_manifest`).
2. Nếu tạo `.meta.json` riêng cho từng `.fbx` nhân vật sẽ sinh nhiều file nhỏ rải rác; ngược lại nếu chỉ gom 1 file tổng thì các tài sản dùng chung (`Shared/Hair/`, `Shared/Outfits/{id}/textures/`) không đứng độc lập để kiểm tra `Skip / Override`.
3. `import_wardrobe` trong `import_to_unreal_component_yaml.component.yaml` đang bị ghi nhầm `executor: python` thay vì `executor: unreal`.
4. Hiện tại đang phải duy trì song song **2 nhánh Blender gần giống nhau** (`daz_to_blender` và `daz_clothes_to_blender` kèm `classify_duf_files`, `Sequence`, `Joint`), trong khi 2 preset `DazBody.py` và `DazClothes.py` giống hệt nhau 66/67 dòng (chỉ khác đúng 1 dòng `materialMethod`: `EXTENDED_PRINCIPLED` vs `FBX_COMPATIBLE`).

**Mục tiêu:**
1. **Gộp gọn 2 nhánh thành 1 `daz_to_blender` duy nhất** (tự nhận diện `character` vs `outfit` theo tên file `.duf`, dùng 2 pin preset tách bạch `body_preset_path` / `outfit_preset_path` và tự skip `bake_mesh` với outfit).
2. **Thống nhất 1 gốc `/Game/Forgity/` & gom gọn Constants (`contracts.yaml`):** Đưa toàn bộ `Characters` vào `/Game/Forgity/Characters/Genesis9/{char}/`; rút gọn constants thừa chỉ giữ các root cốt lõi (`BLENDER_FOLDER`, `UNREAL_ROOT`, `DAZ_FOLDER`, `PDA_PATHS`, `MATERIAL_PATHS`), đường dẫn con do script tự suy theo quy ước chuẩn.
3. Chuẩn hóa **mô hình Metadata 2 tầng (`schema_version = 1`)** để nhánh Blender chỉ truyền **1 pin `manifest_path`** sang nhánh Unreal, và **`import_hair_groom.py` tối giản chỉ nhận `hair_manifest` + `contracts` + `override_existing`**.

---

## 2. Hợp Đồng Dữ Liệu 2 Tầng (`schema_version = 1`)

### Tầng 1 — Shared Sidecar `meta.json` (chỉ cho tài sản dùng chung trong `Shared/`)
1. **`Shared/Hair/{hair_id}/meta.json`** *(dùng làm dấu hiệu `Skip / Override` & nguồn đọc màu/physics cho mọi nhân vật)*:
   ```json
   {
     "schema_version": 1,
     "hair_id": "Sporty_Ponytail",
     "asset_format": "groom_abc",
     "recommended_render_type": "Groom",
     "abc_path": "D:/Games/Projects/MyGame/Shared/Hair/Sporty_Ponytail/Sporty_Ponytail.abc",
     "cap_fbx_path": "D:/Games/Projects/MyGame/Shared/Hair/Sporty_Ponytail/Sporty_Ponytail_Cap.fbx",
     "curve_count": 20350,
     "avg_length_cm": 36.2,
     "length_class": "long",
     "shading": {
       "root_color_linear": [0.18, 0.09, 0.05],
       "tip_color_linear": [0.22, 0.11, 0.06],
       "roughness": 0.35,
       "source": "daz_diffuse_texture_with_tint"
     },
     "physics_preset": {
       "bend_stiffness": 0.06,
       "air_drag": 0.12
     }
   }
   ```
2. **`Shared/Outfits/{outfit_id}/{variant_id}/meta.json`** *(dấu hiệu đã bake xong đúng biến thể màu/texture — `variant_id = "v_" + sha1(source_image_basenames + base_color_tints)[:8]` để 2 nhân vật mặc cùng áo khác màu không ghi đè nhau, còn mặc cùng màu thì tái sử dụng 100%)*:
   ```json
   {
     "schema_version": 1,
     "outfit_id": "XF_Bra",
     "variant_id": "v_a3f91c20",
     "textures_dir": "D:/Games/Projects/MyGame/Shared/Outfits/XF_Bra/v_a3f91c20/textures",
     "baked_files": ["XF_Bra_BaseColor.png", "XF_Bra_Normal.png", "XF_Bra_ORM.png"]
   }
   ```

### Tầng 2 — Character Manifest (`Characters/{char}/manifest.json`)
Không sinh file `.meta.json` lẻ cho từng `.fbx` nhân vật. Toàn bộ đầu ra của 1 nhân vật gom vào **1 file duy nhất**:
```json
{
  "schema_version": 1,
  "character_name": "Roxy",
  "skeleton": "root",
  "blend_file": "D:/Games/Projects/MyGame/Characters/Roxy/Roxy.blend",
  "head_fbx": "D:/Games/Projects/MyGame/Characters/Roxy/Roxy_Head.fbx",
  "body_fbx": "D:/Games/Projects/MyGame/Characters/Roxy/Roxy_Body.fbx",
  "textures_dir": "D:/Games/Projects/MyGame/Characters/Roxy/textures",
  "hair_refs": [
    "D:/Games/Projects/MyGame/Shared/Hair/Sporty_Ponytail/meta.json"
  ],
  "outfits": [
    {
      "outfit_id": "XF_Bra",
      "variant_id": "v_a3f91c20",
      "fbx_path": "D:/Games/Projects/MyGame/Characters/Roxy/outfits/Roxy_XF_Bra.fbx",
      "textures_dir": "D:/Games/Projects/MyGame/Shared/Outfits/XF_Bra/v_a3f91c20/textures",
      "asset_format": "fbx",
      "has_dforce": false,
      "recommended_render_type": "SkeletalMesh"
    }
  ]
}
```

---

## 3. Kế Hoạch Thực Hiện Theo Từng Phase

### Phase 1: Gộp 2 Nhánh Blender Thành 1 `daz_to_blender` Duy Nhất
- **Tác vụ:**
  1. Cập nhật `pipeline-scripts/blender/diffeomorphic_import.py`:
     - Tự phân loại `import_kind` theo tên file `.duf` (dùng đúng luật từ `classify_duf_files.py`: không có `_` hoặc kết thúc bằng `_body/_base/_character/_monolithic` → `"character"`, còn lại có `_` như `Roxy_Outfit1.duf` → `"outfit"`).
     - Cung cấp **2 pin preset tách bạch** (giữ `preset_path` cũ làm fallback tương thích ngược):
       - `body_preset_path` (mặc định trỏ tới `.../presets/daz.easy_import_daz/DazBody.py`) → dùng khi `import_kind == "character"`.
       - `outfit_preset_path` (mặc định trỏ tới `.../presets/daz.easy_import_daz/DazClothes.py`) → dùng khi `import_kind == "outfit"`.
     - Trả thêm output pin **`import_kind`** (`"character"` | `"outfit"`).
  2. Cập nhật `pipeline-scripts/blender/bake_mesh.py`:
     - Thêm tham số `import_kind: str = "character"` → nếu `import_kind == "outfit"`, **skip ngay lập tức** (`status = "SKIPPED"`, 0 giây, không bake lại da!).
  3. **Gom gọn `contracts.yaml` & thống nhất 1 gốc `/Game/Forgity/`:**
     - Chỉ giữ các root constants cốt lõi trong `contracts.yaml`: `BLENDER_FOLDER` (`D:/Games/Projects/MyGame`), `UNREAL_ROOT` (`/Game/Forgity`), `DAZ_FOLDER`, `PDA_PATHS`, `MATERIAL_PATHS` (loại bỏ dần các constant đường dẫn con lẻ tẻ `CHARACTER_FULL_PATH`, `OUTFIT_FULLPATH`, `OUTFIT_TEXTURES`, `SHARED_HAIR_FOLDER`... — script tự suy theo quy ước cố định từ `BLENDER_FOLDER` và `UNREAL_ROOT`).
     - Cập nhật toàn bộ đường dẫn nhân vật từ `/Game/Characters/Genesis9/...` sang **`/Game/Forgity/Characters/Genesis9/...`** trong `classify_character_manifest.py`, `import_character.py`, `import_wardrobe.py`, `import_hair_groom.py`.
  4. Gọn hóa Master Pipeline `pipelines/master/daz_to_unreal.pipeline.yaml`:
     - Rút gọn thành đúng 2 node chính:
       `Start (duf_files) ──▶ daz_to_blender (Batch, maxConcurrency=1) ──▶ import_to_unreal ──▶ Return`
     - Gỡ bỏ `classify_duf_files`, `Sequence`, `Joint`, và xóa/archive `pipelines/components/daz_clothes_to_blender.component.yaml` + `classify_duf_files.component.yaml`.
- **Verification Gate 1:** Chạy dry-run & test trên cả `Roxy.duf` (`import_kind="character"` → chạy `EXTENDED_PRINCIPLED` + `bake_mesh`) và `Roxy_Outfit1.duf` (`import_kind="outfit"` → chạy `FBX_COMPATIBLE` + skip `bake_mesh`).

---

### Phase 2: Chuẩn Hóa Ghi Metadata 2 Tầng Trong `export_assets.py` & `prepare_wardrobe.py`
- **Tác vụ:**
  1. Cập nhật `pipeline-scripts/blender/export_assets.py`:
     - Nhận `import_kind` (`"character"` | `"outfit"`):
       - Nếu `"character"`: xuất `{Char}_Head.fbx` + `{Char}_Body.fbx` (+ các Outfit/Hair đi kèm nếu có).
       - Nếu `"outfit"`: bỏ qua xuất Head/Body, chỉ xuất `{Char}_{Outfit}.fbx` và/hoặc `Shared/Hair/{hair_id}/`.
     - Ghi `Shared/Hair/{hair_id}/meta.json` chuẩn `schema_version = 1` (đủ `shading`, `physics_preset`, `abc_path`, `cap_fbx_path`).
     - Ghi `Characters/{char}/manifest.json` chuẩn `schema_version = 1` (hỗ trợ **merge/append** khi chạy nối tiếp `Roxy_Outfit1.duf` sau `Roxy.duf`, không ghi đè mất `head_fbx`/`body_fbx` đã có!).
     - Không tạo file `.meta.json` lẻ cạnh từng `.fbx` nhân vật.
     - Trả về output pin **`manifest_path`** (cùng với `exported_files` cũ để tương thích ngược).
  2. Cập nhật `pipeline-scripts/blender/prepare_wardrobe.py`:
     - Sau khi bake xong texture vào `Shared/Outfits/{outfit_id}/textures/`, ghi `meta.json` đánh dấu hoàn tất; lần sau nếu thấy `meta.json` + `override_existing == False` thì skip bake ngay.
- **Verification Gate 2:** Chạy `export_assets.py` trên `Roxy.blend` (và test merge khi chạy thêm 1 outfit `.duf`) → kiểm tra `Characters/Roxy/manifest.json` và `Shared/Hair/.../meta.json` hợp lệ, đầy đủ trường, không mất dữ liệu cũ khi chạy nối tiếp.

---

### Phase 3: Nâng Cấp `classify_character_manifest.py` Đọc Trực Tiếp `manifest_path`
- **Tác vụ:**
  1. Bổ sung tham số đầu vào `manifest_paths: Optional[Union[str, List[str]]] = None` (giữ `fbx_files` cũ để tương thích ngược).
  2. Khi nhận `manifest_paths`:
     - Đọc `Characters/{char}/manifest.json` (tự deduplicate nếu cùng 1 nhân vật chạy nhiều `.duf` đẩy ra cùng 1 `manifest_path`) + tự load các file `Shared/Hair/{id}/meta.json` trong `hair_refs`.
     - Xuất tách 3 output pin rõ ràng:
       - `character_manifest`: chứa `head_fbx`, `body_fbx`, `textures_dir`, `character_name`, material/schema decisions.
       - `wardrobe_manifest`: chứa danh sách `outfits` (mỗi món mang sẵn `fbx_path`, `textures_dir` dùng chung, `has_dforce`, `recommended_render_type`, `SlotTag`, `DisplayName`) và **gán đích UE5 chuẩn Mirror 1-1**:
         - `textures_folder`: **`/Game/Forgity/Shared/Outfits/{outfit_id}/Textures`** (dùng chung giữa mọi nhân vật!)
         - `materials_folder`: **`/Game/Forgity/Shared/Outfits/{outfit_id}/Materials`** (dùng chung `MI_{outfit_id}`!)
         - `mesh_folder` / `data_asset_folder`: **`/Game/Forgity/Characters/Genesis9/{char}/Outfits`** (riêng từng nhân vật cho `SKM_{char}_{outfit}` và `DA_{char}_{outfit}`).
       - `hair_manifest`: chứa danh sách các bộ tóc đã resolve (`hair_id`, `abc_path`, `cap_fbx_path`, `meta_path`, `character_name`, `target_head_skm_path = /Game/Forgity/Characters/Genesis9/{char}/SKM_{char}_Head`, `shading`, `physics_preset`).
- **Verification Gate 3:** Chạy `classify_character_manifest.py` (dry-run / unit test với file `manifest.json` mẫu) → xác nhận 3 đầu ra `character_manifest`, `wardrobe_manifest`, `hair_manifest` đầy đủ và đúng định dạng.

---

### Phase 4: Tối Giản `import_hair_groom.py` Theo Manifest & Đồng Bộ `import_to_unreal` YAML
- **Tác vụ:**
  1. Tối giản **`pipeline-scripts/unreal/import_hair_groom.py`** chạy thuần theo manifest (càng ít pin càng tốt):
     - Chữ ký `main()` tối giản chỉ gồm **3 pin chính**:
       - `hair_manifest` (từ `classify_character_manifest`, chứa đủ danh sách tóc đã resolve kèm `abc_path`, `cap_fbx_path`, `shading`, `physics_preset`, `character_name`, `target_head_skm_path`)
       - `contracts` (tự lấy `M_Hair_Strands` và `DF_HairCards_Hero`, fallback theo quy ước `/Game/Forgity/Shared/Hair/_Templates/DF_HairCards_Hero`)
       - `override_existing: bool = False`
     - Bỏ các pin đơn lẻ rườm rà khỏi UI signature chính (có thể nhận qua `**kwargs` nếu test cũ cần).
     - Toàn bộ đường dẫn đích bám theo 1 gốc **`/Game/Forgity/`**:
       - Shared Groom: `/Game/Forgity/Shared/Hair/{hair_id}/GR_{hair_id}`
       - Per-Character Binding: `/Game/Forgity/Characters/Genesis9/{char}/Bindings/GRB_{hair_id}_{char}` (bind vào `/Game/Forgity/Characters/Genesis9/{char}/SKM_{char}_Head`).
  2. Cập nhật `pipeline-scripts/unreal/import_wardrobe.py`:
     - Hỗ trợ **`Shared/Outfits/{outfit_id}/Textures`** và **`Shared/Outfits/{outfit_id}/Materials`** từ `wardrobe_manifest` kèm cờ `override_existing: bool = False`: nếu Texture / Material Instance đã tồn tại trong `Shared/Outfits/{outfit_id}/` và `override_existing == False` → **skip import/tạo lại**, tái sử dụng thẳng asset đã có và gán vào `SKM_{char}_{outfit}`.
  3. Cập nhật `pipelines/components/import_to_unreal_component_yaml.component.yaml`:
     - Sửa `import_wardrobe` từ `executor: python` → `executor: unreal`.
     - Nối gọn các data edges:
       - `start.manifest_paths` → `classify_character_manifest.manifest_paths`
       - `classify_character_manifest.hair_manifest` → `import_hair_groom.hair_manifest`
       - `inspect_game_contracts.contracts` → `import_hair_groom.contracts`
- **Verification Gate 4:** Kiểm tra toàn bộ YAML không có edge đứt / sai tên pin; chạy dry-run `import_hair_groom.py` với `hair_manifest` 2 bộ tóc (1 mới, 1 trùng) xác nhận skip đúng khi `override_existing=False`; toàn bộ pytest trong `pipeline-scripts/tests/` pass 100%.

---

### Phase 5: Nâng Cấp `bake_mesh.py` → `optimize_character.py` (Downscale 2D Cho `Eyes`, `Mouth`, `Eyelashes`, `Eyebrows`)
**Mục tiêu:** Đổi tên `bake_mesh.py` thành `optimize_character.py` phản ánh đúng vai trò tối ưu toàn diện nhân vật, mở rộng `resolution_map` để tự động hạ độ phân giải ảnh 2D cho các bộ phận phụ (không bake Cycles để bảo toàn shader khúc xạ mắt và alpha lông mi/lông mày).

- **Bảng `resolution_map` mặc định ("mì ăn liền"):**
  ```json
  {
    "Head": 4096,
    "Body": 4096,
    "Nails": 512,
    "Eyes": 1024,
    "Mouth": 512,
    "Eyelashes": 1024,
    "Eyebrows": 1024
  }
  ```
- **Tác vụ:**
  1. Đổi tên `pipeline-scripts/blender/bake_mesh.py` → **`pipeline-scripts/blender/optimize_character.py`** (xóa file cũ sau khi đổi tên và cập nhật tham chiếu).
  2. Giữ nguyên luồng Cycles Bake cho `Head`, `Body`, `Nails` theo `resolution_map` (vẫn giữ auto-skip khi `import_kind == "outfit"`).
  3. Bổ sung bước **Fast 2D Texture Downscale** cho nhóm bộ phận phụ (`Eyes`, `Mouth/Teeth/Tongue`, `Eyelashes`, `Eyebrows`):
     - Quét cả `preserved_slots` trên Body mesh lẫn các object phụ đi theo đầu (`Genesis 9 Eyes Mesh`, `Genesis 9 Mouth Mesh`, `Genesis 9 Eyelashes Mesh`, `Eyebrows`).
     - Với mỗi `ShaderNodeTexImage` có ảnh gốc lớn hơn kích thước mục tiêu trong `resolution_map`:
       - **KHÔNG sửa đè ảnh gốc trong thư viện DAZ!**
       - Tạo bản sao/resize 2D (`img.scale(target_res, target_res)` hoặc Pillow Lanczos) lưu vào `Characters/{char}/textures/{part}_{orig_stem}.png` (giữ nguyên color space sRGB vs Non-Color và kênh Alpha nếu có) rồi trỏ `node.image` sang file đã resize.
     - Trả danh sách các file ảnh đã resize vào `baked_files` / `optimized_textures`.
  4. Đồng bộ lại tham chiếu tool từ `local:blender/bake_mesh` → **`local:blender/optimize_character`** trong `pipelines/components/daz_to_blender.component.yaml` và cập nhật các bài test trong `pipeline-scripts/tests/` (vd. `test_blender_streamline.py`).
  5. Kiểm tra `pipeline-scripts/unreal/import_character.py`: đảm bảo `max_texture_size` bảo toàn đúng chuẩn (`Head=4096`, `Body=2048`, `Eyes/Eyelashes/Eyebrows=1024`, `Nails/Mouth=512`).
- **Verification Gate 5:**
  - Chạy `optimize_character.py` trên 1 nhân vật mẫu (`Roxy.blend` hoặc `Mandy.blend`) bằng Blender 5.2.0 LTS → xác nhận `Head=4096`, `Body=4096`, `Nails=512`, `Eyes=1024`, `Mouth=512`, `Eyelashes/Eyebrows=1024` (không làm hỏng shader mắt hay mất alpha lông mi, không ghi đè file DAZ gốc).
  - Chạy lại toàn bộ pytest trong `pipeline-scripts/tests/` pass 100%, và `rg "bake_mesh"` trong workspace trả về 0 tham chiếu sót.

---

### Phase 6: Chuyển Tóc Sang `CURVES` Trong `prepare_wardrobe.py` & Lọc Chặt `Body / Hair / Outfit` Trong `export_assets.py`
**Mục tiêu:** Khắc phục lỗi xuất nhầm Body (`Roxy_Scarlett.fbx`) vào `outfits/`, bổ sung `brow/eyebrow` vào `HEAD_AUX_KW`, và chuyển hoàn toàn bước `Make Hair (CURVES)` vào `prepare_wardrobe.py` (trước `save_scene`) với 3 đường dữ liệu tường minh sang `export_assets.py`.

- **Tác vụ:**
  1. **Cập nhật `pipeline-scripts/blender/prepare_wardrobe.py`:**
     - Đổi input pin `convert_hair_curves` → **`convert_hair_to_curves: bool = True`** (bỏ hẳn logic cũ ép `CURVES` sang polygon ribbon mesh).
     - Khi gặp mesh tóc DAZ (không phải `Cap-1` / `Eyebrows` / `Eyelashes`) và `convert_hair_to_curves == True`:
       - Gọi Diffeomorphic `Make Hair` (`bpy.ops.daz.make_hair(output='HAIR_CURVES', ...)`) chuyển sang đối tượng `CURVES` thật.
       - Tự động đặt `Viewport Amount = 1.0` trên modifier `Duplicate Hair Curves` (WYSIWYG).
       - Giữ riêng `Cap-1` (không join `Cap-1` vào tóc).
     - Tách rõ 2 output pins:
       - **`prepared_meshes`**: chỉ chứa các món quần áo / giày / phụ kiện `MESH` (đã loại trừ tuyệt đối `character_body`, `Cap-1`, `HEAD_AUX_KW`, và mesh tóc nguồn).
       - **`hair_curves`**: danh sách tên đối tượng `CURVES` tóc trong scene sẵn sàng xuất `.abc`.
  2. **Vá lọc & bổ sung pin tường minh trong `pipeline-scripts/blender/export_assets.py`:**
     - Thêm `"brow"`, `"eyebrow"` vào **`HEAD_AUX_KW`** (gộp vào `{Char}_Head.fbx`, không xuất nhầm thành Outfit).
     - Thêm input pins tường minh: **`body_object: str = ""`** và **`hair_objects: Optional[List[str]] = None`**.
     - Áp dụng bộ lọc loại trừ 4 điều kiện cho **CẢ 2 nhánh** (có/không có `target_objects`) để không bao giờ xuất nhầm Body (vd. `Scarlett Mesh`) vào `outfits/`:
       1. Loại trừ `body_object` / `primary_body_name` **VÀ** mọi mesh có material slot chứa cặp `Head` + `Body` hoặc `M_..._Body` / `Torso` / `Nails`.
       2. Loại trừ `HEAD_AUX_KW` (đã gồm `brow`/`eyebrow`).
       3. Loại trừ Hair Cap (`cap`, `scalp`, `skullcap`).
       4. Loại trừ mesh tóc nguồn / `CURVES`.
  3. **Bổ sung Content Hash `variant_id` cho Outfit & Hair Material Variant (chống ghi đè khi 2 nhân vật mặc cùng đồ nhưng khác màu):**
     - **Trong `prepare_wardrobe.py` & `export_assets.py`:**
       - Tính `variant_id = "v_" + sha1(sorted(source_texture_basenames + quantized_base_color_tints))[:8]` cho từng Outfit trước khi bake/export.
       - Lưu texture bake vào **`Shared/Outfits/{outfit_id}/{variant_id}/textures/`** kèm **`Shared/Outfits/{outfit_id}/{variant_id}/meta.json`** (kiểm tra `Skip / Override` theo đúng folder `{variant_id}/`).
       - Ghi `"variant_id"` và `"textures_dir"` (trỏ tới đúng folder `{variant_id}/textures`) vào từng mục outfit trong `Characters/{char}/manifest.json`.
     - **Trong `classify_character_manifest.py` & `import_wardrobe.py`:**
       - Mirror 1-1 bên Unreal:
         - `textures_folder`: **`/Game/Forgity/Shared/Outfits/{outfit_id}/{variant_id}/Textures`**
         - `materials_folder`: **`/Game/Forgity/Shared/Outfits/{outfit_id}/{variant_id}/Materials`** (tên `MI_{outfit_id}_{variant_id}`).
       - Cùng `outfit_id` + cùng `variant_id` → **Skip & tái sử dụng 100%**; khác `variant_id` → tạo biến thể riêng, không ghi đè bản cũ.
     - **Trong `import_hair_groom.py`:** Giữ chung 1 `GR_{hair_id}` duy nhất trong `/Game/Forgity/Shared/Hair/{hair_id}/`, nhưng đặt tên Material Instance theo hash màu từ `shading` (**`MI_{hair_id}_{color_hash}`**) để 2 nhân vật đội cùng 1 kiểu tóc khác màu dùng chung Groom + Atlas mà vẫn có màu riêng!
  4. **Cập nhật `pipelines/components/daz_to_blender.component.yaml`:**
     - Cập nhật pin `convert_hair_to_curves: true` trên `prepare_wardrobe`.
     - Nối đủ 3 đường dữ liệu tường minh vào `export_assets`:
       - `inspect_scene.body_mesh` → `export_assets.body_object`
       - `prepare_wardrobe.prepared_meshes` → `export_assets.target_objects`
       - `prepare_wardrobe.hair_curves` → `export_assets.hair_objects`
- **Verification Gate 6:**
  - Chạy lại pipeline trên `Roxy.duf` (hoặc `Roxy.blend` có mặc đồ + tóc):
    - Xác nhận `Characters/Roxy/outfits/` **KHÔNG còn `Roxy_Scarlett.fbx`**, chỉ chứa đúng quần áo (`Roxy_LFActiveStyleBra.fbx`, `Roxy_LFActiveStylePanty.fbx`).
    - Xác nhận mỗi outfit trong `manifest.json` có `variant_id` (`v_xxxxxxxx`) và `textures_dir` trỏ đúng vào `Shared/Outfits/{outfit_id}/{variant_id}/textures`.
    - Test với 2 vật liệu màu khác nhau cho cùng 1 `outfit_id` → xác nhận sinh ra 2 `variant_id` khác nhau, không ghi đè lẫn nhau; cùng màu → cùng `variant_id` và skip thành công.
    - Xác nhận tóc được chuyển sang `CURVES` (lưu sẵn trong `Roxy.blend`) và xuất vào `Shared/Hair/{hair_id}/` (`.abc` + `_Cap.fbx` + `meta.json`).
    - Toàn bộ pytest trong `pipeline-scripts/tests/` pass 100%.

---

### Phase 7: Tiền Xử Lý Incremental Delta (`classified_cache.json`) Trước Khi Gọi AI Trong `classify_character_manifest.py`
**Mục tiêu:** Giữ `Characters/{char}/manifest.json` làm hồ sơ tổng SSOT (giống `package.json` để rebuild toàn bộ nhân vật chỉ bằng 1 file), đồng thời thêm bước tiền xử lý **Delta Cache** ngay đầu `classify_character_manifest.py` để khi chạy thêm `Roxy_Outfit1.duf`, AI **chỉ nhận đúng các món mới/thay đổi** (0 token cho đồ cũ & Hair Groom).

- **Tác vụ:**
  1. **Thêm bước Pre-Filter & `Characters/{char}/classified_cache.json` trong `pipeline-scripts/ai/classify_character_manifest.py`:**
     - **Hair Groom (`hair_refs`):** Không bao giờ nạp vào prompt AI (0 token) — đọc thẳng `Shared/Hair/{id}/meta.json` và chuyển sang `hair_manifest`.
     - **Fingerprint cho từng asset (`head_fbx`, `body_fbx`, mỗi item trong `outfits`):**
       - Tính `fingerprint = sha1(fbx_path + file_size + mtime_ns + variant_id + slots_signature)[:16]`.
     - **Logic Delta Cache:**
       - Đọc `Characters/{char}/classified_cache.json` (nếu có).
       - Với từng item:
         - Nếu đã có trong `classified_cache.json` **VÀ** khớp `fingerprint` **VÀ** `override_existing == False`: **KHÔNG gửi lên AI** — lấy lại decision đã cache (đánh dấu `from_cache: true` / lọc bỏ khỏi danh sách cần import lại nếu asset UE5 đã tồn tại, hoặc trả về đầy đủ nhưng bỏ qua bước gọi LLM).
         - Nếu là item mới (`Roxy_Outfit1`) hoặc `fingerprint` đổi hoặc `override_existing == True`: gom vào batch `pending_ai_items` → **CHỈ gọi LLM cho đúng `pending_ai_items`** → cập nhật & lưu lại `classified_cache.json`.
       - Nếu `pending_ai_items` rỗng → **bỏ qua hoàn toàn lệnh gọi API LLM (0 token, 0ms!)**.
  2. **Kiểm tra bổ sung `daz.make_hair` trong `prepare_wardrobe.py`:**
     - Đảm bảo khi gọi `bpy.ops.daz.make_hair("EXEC_DEFAULT", output="HAIR_CURVES")` có truyền/select kèm **`body_obj` (Human)** nếu có trong scene (tránh `Human: None` không snap roots vào đầu) và verify chạy thực tế trên 1 file `.blend` có tóc Hair Cards.
- **Verification Gate 7:**
  - Chạy `classify_character_manifest.py` lần 1 trên `Characters/Roxy/manifest.json` → ghi `classified_cache.json`.
  - Thêm 1 outfit mới (`Roxy_OutfitTest`) vào `manifest.json` rồi chạy lần 2 với `override_existing=False` → xác nhận log chỉ gửi **đúng 1 item mới** lên AI (các item cũ dùng cache 0 token); chạy lần 3 không thay đổi gì → **0 lần gọi LLM**.
  - Toàn bộ pytest trong `pipeline-scripts/tests/` pass 100%.

---

### Phase 8: Chuẩn Hóa Flow Tách `Cap-1` & Gọi Diffeomorphic `Make Hair` An Toàn Trong `prepare_wardrobe.py`
**Bối cảnh (lỗi thực tế trên `Roxy.blend` — `Sioda Hair Mesh`):**
Khi gọi trực tiếp `bpy.ops.daz.make_hair` lên mesh tóc DAZ mà **chưa tách `Cap-1`** (và chưa chọn kèm `body_obj`), Diffeomorphic với `useSeparateLoose=True` bị vỡ thành **1.000 mảnh rời `Sioda Hair Mesh.001..999`** làm rác toàn bộ scene và không ra `CURVES`. Đồng thời `viewFactor` mặc định của Diffeomorphic là `0.1` (lệch Viewport vs Export) và `childRadius` mặc định `10.0 mm` làm xù tóc.

- **Quy trình 6 bước bắt buộc trong `_convert_mesh_hair_to_curves()` (`pipeline-scripts/blender/prepare_wardrobe.py`):**
  1. **Trích xuất màu tóc gốc & tạo bản làm việc tạm (`hair_work`):**
     - Trước khi đụng vào topology, trích xuất màu tóc (`shading`: `root_color_linear`, `tip_color_linear`, `roughness`) từ material tóc gốc để lưu lại (gắn lên `CURVES` sau khi tạo xong).
     - Ghi snapshot `before_objs = set(bpy.data.objects)` để dọn sạch 100% mảnh rời nếu `make_hair` gặp lỗi.
  2. **Tách riêng `Cap-1` & lọc sạch polygon không phải lá tóc trên `hair_work`:**
     - Dựa theo tên material slot:
       - Nhóm Cap (`cap`, `scalp`, `skullcap`): **tách riêng** các polygon này thành object `{HairName}_Cap` (giữ nguyên Armature modifier & Skin Weights để `export_assets.py` xuất `{hair_id}_Cap.fbx`).
       - Nhóm rác / phụ kiện không phải lá tóc (`band`, `tie`, `ribbon`, `clip`, `pin`, `fingernail`, `body`, slot rỗng): xóa khỏi `hair_work` (còn `band/tie` có thể tách riêng nếu cần).
       - Xóa các material slot thừa không còn polygon trên `hair_work` → lúc này `hair_work` **chỉ còn 100% lá tóc (Hair Strips)**.
  3. **Chọn đúng đối tượng chuẩn Diffeomorphic:**
     - Deselect tất cả → select `hair_work` và (nếu có) select kèm `body_obj` (Human) với **`hair_work` là `active` object** để Diffeomorphic nhận diện đúng cả `Hair` và `Human` (Snap Roots / Parent To Head).
  4. **Gọi `bpy.ops.daz.make_hair` với bộ thông số tiêu chuẩn đã kiểm chứng (cho scene DAZ `METRIC`, `scale_length = 0.01`):**
     ```python
     # Kiểm tra scale_length thực tế của scene (DAZ chuẩn là 0.01 = cm; mét chuẩn là 1.0)
     # Diffeomorphic tự nhận đơn vị mm cho childRadius / hairRadius theo scene scale
     make_hair_kwargs = dict(
         output="HAIR_CURVES",
         strandType="SHEET",
         strandOrientation="TOP",      # Nếu ra 0 curves -> tự fallback thử lại "BOTTOM"
         useSingleOutput=True,
         useSeparateLoose=True,
         useCheckStrips=True,
         useSnapRoots=True,
         keepMesh=False,
         sparsity=1,
         childThreshold=10000,
         nRenderChildren=4,            # Chuẩn cân bằng độ dày & hiệu năng (tránh mặc định 10 quá nặng)
         viewFactor=1.0,               # BẮT BUỘC 1.0 (WYSIWYG — mặc định 0.1 gây lệch Viewport vs Export)
         childRadius=4.0,              # 4.0 mm (tránh mặc định 10.0 mm gây xù rơm đỉnh đầu)
         hairRadius=0.10,              # 0.10 mm
         strandShape="STANDARD",
         deformType="NONE",
         useHeadParent=True,
     )
     ```
     - *(Lọc kwargs theo `bpy.ops.daz.make_hair.get_rna_type().properties` để an toàn qua các phiên bản Diffeomorphic.)*
  5. **Dọn rác tuyệt đối (Atomic Cleanup trong `finally:`):**
     - Xóa toàn bộ các mesh mảnh rời tạm sinh ra giữa chừng (`set(bpy.data.objects) - before_objs` có `type == 'MESH'` ngoại trừ `{HairName}_Cap`) → **tuyệt đối không bao giờ để lại `Sioda Hair Mesh.001..999`**.
     - Nếu `make_hair` thành công: ẩn/xóa mesh tóc gốc khỏi scene để không xuất nhầm vào `outfits/`, gắn `forgity_hair_shading` lên `CURVES` mới, và ép `Viewport Amount = 1.0` trên modifier `Duplicate Hair Curves`.
  6. **Chuẩn hóa `Radius` theo `scene.unit_settings.scale_length`:**
     - Sau khi `make_hair` tạo modifier `Duplicate Hair Curves`, kiểm tra `Radius` thực tế trong Blender units so với `scale_length` (`target_radius_m = 0.004` tức 4 mm; nếu scene đang ở `scale_length = 0.01` mà modifier bị kẹt ở `0.001` quá khít hoặc `> 0.02` quá xù thì chuẩn hóa về đúng tỷ lệ đầu).
- **Verification Gate 8:**
  - Chạy `prepare_wardrobe.py` + `export_assets.py` trên `D:\Games\Projects\MyGame\Characters\Roxy\Roxy.blend` (hoặc `Roxy.duf` có `Sioda Hair Mesh`):
    - Xác nhận tách được **`Sioda_Hair_Cap`** riêng (`polys < 5000`, giữ nguyên `Cap-1`), **KHÔNG còn 1.000 mảnh `Sioda Hair Mesh.001..999`**.
    - Xác nhận sinh ra đúng 1 đối tượng **`CURVES`** hoàn chỉnh (`Viewport Amount = 1.0`) và xuất thành công `Shared/Hair/Sioda_Hair/Sioda_Hair.abc` + `Sioda_Hair_Cap.fbx` + `meta.json` (đủ `shading` + `physics_preset`).

---

### Phase 9: Smart Bake Mode Theo Skin Input Hash (`bake_cache.json`) Trong `optimize_character.py`
**Mục tiêu:** Khi chạy lại pipeline trên cùng nhân vật (ví dụ mở `Roxy.duf` chỉ để thay tóc hoặc thêm outfit rồi Save, hoặc chạy lại để test bước sau), `optimize_character.py` tự nhận diện bộ da/mắt/miệng **không đổi** và **bỏ qua hoàn toàn Cycles Bake + 2D Downscale** (giảm từ 1–3 phút xuống ~2 giây), trong khi vẫn tự động bake lại ngay nếu người dùng sửa hình xăm, đổi skin, đổi độ phân giải, hoặc xóa mất file texture.

- **Tác vụ:**
  1. **Thêm pin `bake_mode: Literal["Smart", "Force", "Skip"] = "Smart"` vào `optimize_character.py` (`main()`):**
     - `import_kind == "outfit"` hoặc `bake_mode == "Skip"`: giữ nguyên hành vi bỏ qua (trả về `SKIPPED`).
     - `bake_mode == "Force"`: luôn chạy full Cycles Bake + 2D Downscale và ghi đè cache.
     - `bake_mode == "Smart"` (mặc định): kiểm tra cache theo **Skin Input Hash** dưới đây.
  2. **Tính `skin_signature` (SHA-1) cho Body + Auxiliary (`Eyes`, `Mouth`, `Eyelashes`, `Eyebrows`):**
     - Thu thập thông tin đầu vào bất biến (không phụ thuộc tóc/quần áo trên nhân vật):
       - **Bake config:** `resolution_map`, `pack_mode`, `normal_format`, `margin`, `uv_name`.
       - **Body/Head/Nails material inputs:** Duyệt qua toàn bộ `material_slots` của `body_obj`: tên material, số lượng polygon, danh sách mọi node `TEX_IMAGE` (`abspath(image.filepath)`, `file_size`, `mtime_ns`), và giá trị mặc định của các node `MIX` / `BSDF_PRINCIPLED` / `HUE_SAT` / `RGB` (bắt được cả trường hợp đổi màu da hoặc thêm lớp hình xăm `LIE` trong DAZ).
       - **Auxiliary material inputs:** Tương tự cho `Eyes`, `Mouth`, `Eyelashes`, `Eyebrows` (`filepath`, `file_size`, `mtime_ns` + target resolution từ `resolution_map`).
     - Băm thành `skin_signature = sha1(canonical_json)[:16]` (tách riêng 2 khóa `body_signature` và `aux_signature` để nếu chỉ đổi mắt/miệng thì không phải bake lại da Body!).
  3. **Lưu & kiểm tra `Characters/{char}/bake_cache.json`:**
     - Vị trí file cache: cạnh thư mục `textures/` (tức `Path(out_dir).parent / "bake_cache.json"`).
     - Schema:
       ```json
       {
         "schema_version": 1,
         "body_signature": "a1b2c3d4e5f67890",
         "aux_signature": "0987654321fedcba",
         "baked_maps": { "Head": {...}, "Body": {...}, "Nails": {...} },
         "aux_outputs": { "original_image_key": "D:/.../textures/Eyes_Thelona_Eyes.png" }
       }
       ```
     - **Điều kiện Cache Hit (bắt buộc đủ cả 2):**
       1. Signature khớp 100% với `bake_cache.json`.
       2. **100% file PNG đầu ra** trong `baked_maps` / `aux_outputs` đều còn tồn tại trên đĩa và có `file_size > 1024` bytes (chống dùng lại file bị xóa hoặc hỏng).
  4. **Fast Re-wire khi Cache Hit (QUAN TRỌNG — không return rỗng!):**
     - Khi `body_signature` **Cache Hit**:
       - **Bỏ qua hoàn toàn Cycles Bake (`bpy.ops.object.bake`)**.
       - Vẫn chạy bước **nhanh (< 2 giây)**: tạo/pack `UVMap_Baked` (deterministic theo cùng `margin`), load lại các file PNG đã có từ `baked_maps` (`colorspace = sRGB` cho BaseColor, `Non-Color` cho Normal/Roughness), và gán lại 3 material sạch `M_*_Head`, `M_*_Body`, `M_*_Nails` lên `body_obj` để `export_assets.py` xuất đúng material đã bake.
     - Khi `aux_signature` **Cache Hit**:
       - **Bỏ qua bước 2D numpy downscale & ghi PNG**.
       - Chỉ trỏ lại `node.image` của các mesh `Eyes`, `Mouth`, `Eyelashes`, `Eyebrows` về đúng file PNG đã có trong `Characters/{char}/textures/`.
     - In log rõ ràng: `[optimize_character] SMART CACHE HIT (body=CACHED, aux=CACHED) — skipped Cycles Bake & 2D Downscale.` hoặc lý do miss (`signature changed` / `missing output file`).
- **Verification Gate 9:**
  - Chạy lần 1 (`bake_mode="Smart"`) trên `Roxy.blend` → chạy full bake và sinh `Characters/Roxy/bake_cache.json`.
  - Chạy lần 2 (`bake_mode="Smart"`) không sửa da (hoặc thêm 1 mesh tóc/áo giả vào scene) → log xác nhận `SMART CACHE HIT`, thời gian `< 5s`, `body_obj` vẫn mang đủ 3 material `M_Scarlett_Mesh_Head/Body/Nails` trỏ đúng PNG trong `Characters/Roxy/textures/`.
  - Xóa thử 1 file `Scarlett_Mesh_Nails_BaseColor.png` hoặc đổi `resolution_map["Nails"]` sang `1024` rồi chạy lần 3 → log xác nhận `CACHE MISS` và tự động bake lại.
  - Bổ sung unit tests cho `compute_skin_signature` và logic Cache Hit/Miss trong `pipeline-scripts/tests/` và đảm bảo toàn bộ pytest pass 100%.

---

## 4. Lệnh Bàn Giao Cho Hydrogen

> *"Thực hiện **Phase 9** trong kế hoạch `d:\FullStack\Automation\.agents\plans\2026-12-16-bl-062-two-tier-export-metadata-and-manifest-driven-unreal-import.md` (thêm `bake_mode="Smart"|"Force"|"Skip"` và cơ chế Smart Cache theo Skin Input Hash `bake_cache.json` + Fast Re-wire trong `optimize_character.py`)."*
