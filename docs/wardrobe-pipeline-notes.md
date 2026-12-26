# Ghi Chú Kỹ Thuật & Quy Trình: Hệ Thống Modular Wardrobe (DAZ Studio → Blender → UE 5.8)

> **Phạm vi tài liệu:** Tài liệu này mô tả quy trình nghiệp vụ, nguyên lý kỹ thuật và các quy ước tích hợp của hệ thống **Character & Modular Wardrobe Pipeline** (tách biệt hoàn toàn với kiến trúc nền tảng ứng dụng Forgity và không chứa mã nguồn nội bộ).

---

## 1. Bối Cảnh & Chuyển Dịch Kiến Trúc (Rời Bỏ Unreal Mutable)

### Vì sao không dùng Unreal Mutable?

- **Chi phí biên dịch nặng:** Mutable yêu cầu dựng đồ thị `CustomizableObject` phức tạp và biên dịch lại mỗi khi thay đổi cấu trúc trang phục.
- **Khó tự động hóa headless:** Việc tạo/cập nhật đồ thị Mutable bằng script tự động rất mong manh khi nâng cấp phiên bản Engine.
- **Khó kiểm soát đa tầng:** Đồ DAZ Studio thường có nhiều lớp chồng (đồ lót, vớ, váy, áo khoác, tóc, lông cơ thể, giày cao gót) kèm geoshell/tattoo; xử lý cắt xuyên da bằng Mutable thiếu linh hoạt.

### Giải pháp thay thế: Native UE 5.8 + `ForgityWardrobe`

Thay vì gộp mesh qua Mutable, hệ thống sử dụng kiến trúc **Modular Skeletal Mesh** thuần Unreal kết hợp plugin runtime `ForgityWardrobe`:

- **Gắn xương đồng bộ:** Các món trang phục dùng chung Skeleton Genesis 9 với Body và chạy đồng bộ tư thế qua `SetLeaderPoseComponent`.
- **Xử lý xuyên da tại Runtime (Culling & Pulling):** Khi mặc trang phục hoặc chuyển lớp, `ForgityWardrobe` thực hiện ẩn/xóa mặt lưới bị che (`CullInner`) hoặc kéo nhẹ bề mặt lớp trong (`PullInner`) dựa trên bản đồ UV dùng chung (`UV1`) và mặt nạ che (`BodyMask`).
- **Tách biệt dữ liệu:** Mỗi nhân vật là một Profile (`PDA_CharacterProfile`), mỗi trang phục/tóc/phụ kiện là một Data Asset độc lập (`PDA_WardrobeItem`) liên kết ngược về nhân vật sở hữu.

---

## 2. Sơ Đồ Quy Trình 4 Chặng

```text
[1. DAZ Studio (.duf)]
        │  Diffeomorphic Bridge
        ▼
[2. Blender Headless]
   • Phân loại & lọc rác scene (tách Body, Anatomical, Hair, BodyHair, Wardrobe, Accessory)
   • Dọn dẹp vật liệu, xóa Emitter Cap vô hình của tóc, auto-rig phụ kiện cứng
   • Chuẩn hóa UV0 (UDIM lệch tile) + Bake 2K ORM cho đồ nhiều slot
   • Chiếu UV1 dùng chung (UV_BodyProxy) & xuất BodyMask RGBA
   • Xuất FBX + Sidecar Metadata (.meta.json kèm Shader Hints)
        │
        ▼
[3. AI Classification (Contract-Driven)]
   • Đối chiếu Contract thực tế quét từ UE5 (Master Materials + PDA Schemas)
   • Chọn Master Material, ánh xạ Texture/Scalar/Vector, điền Enum Slot & Soft Reference
        │
        ▼
[4. Unreal Engine 5.8 Ingestion & Runtime]
   • Batch import Textures & FBX (Body trước để tạo Skeleton, Wardrobe dùng chung Skeleton)
   • Tạo Material Instance (Substrate) + Data Asset (PDA_CharacterProfile / PDA_WardrobeItem)
   • Runtime: ForgityWardrobe giải quyết xuyên da + tự tính High-Heel Pose Offset
```

---

## 3. Nguyên Lý `UV1` (`UV_BodyProxy`), `BodyMask` & 3 Nhóm Tài Sản

Để vừa đảm bảo khả năng chống xuyên da chính xác, vừa giữ pipeline đơn giản không đẻ thêm dây nối phức tạp, toàn bộ tài sản mặc được chia làm đúng **3 chế độ xử lý**:

| Nhóm tài sản                        | Vai trò                                   | `UV1` (`UV_BodyProxy`) | `BodyMask.png` | Ý nghĩa vận hành                                                                                      |
| :---------------------------------- | :---------------------------------------- | :--------------------: | :------------: | :---------------------------------------------------------------------------------------------------- |
| **Quần áo (`Wardrobe`)**            | Áo, quần, váy, đồ lót, giày, vớ, găng tay |           Có           |     **Có**     | Che/kéo da Body và các lớp đồ bên trong; có thể bật `HideBody`.                                       |
| **Tóc & Lông (`Hair`, `BodyHair`)** | Tóc đầu, lông cơ thể, lông mày 3D         |           Có           |   **Không**    | Không che Body (`HideBody = false`), nhưng sẵn `UV1` để lớp trên che lại (mũ có thể ép đỉnh tóc đầu). |
| **Phụ kiện cứng (`Accessory`)**     | Kính, khuyên tai, đồng hồ, túi            |       **Không**        |   **Không**    | Giữ nguyên hình dạng cứng, không bị bóp méo hay cắt bởi lớp vải.                                      |

### Quy tắc tách `Hair` vs `BodyHair`

- Lông cơ thể (pubic/body/chest/arm/leg hair) được tách riêng khỏi tóc đầu dựa trên từ khóa **và** kiểm tra cao độ hình học (phần lưới nằm dưới vùng cổ so với chiều cao Body).
- Mục đích: tránh gộp nhầm lông cơ thể vào chung file FBX với tóc đầu khi thay kiểu tóc, đồng thời giữ đúng phân tầng hiển thị trong game.

### Cấu trúc `BodyMask.png` (RGBA)

- **Kênh RGB:** Mặt nạ vùng da/lớp trong bị che phủ theo bố cục UDIM chuẩn hóa trên `UV1`.
- **Kênh Alpha:** Độ nổi (relief height) có làm mềm viền (feather), dùng cho xử lý dịch chuyển bề mặt (WPO/pull) mượt ở ranh giới vải.

---

## 4. Tự Động Cân Chỉnh Tư Thế Giày Cao Gót (High-Heel Pose Offset)

### Nguyên lý cốt lõi

Khi xuất từ DAZ qua Diffeomorphic, tư thế bàn chân của giày cao gót (góc dốc cổ chân, bàn chân, ngón chân) đã được **bake trực tiếp vào Rest Pose của `RefSkeleton`** trên file `SKM_Shoes`, đồng thời phần gót đẩy biên dưới (`Min.Z`) xuống giá trị âm.

Nhờ đặc điểm này, phía Unreal Engine không cần nhận thêm file cấu hình tư thế rời từ Blender:

1. Khi trang bị giày, `ForgityWardrobe` so sánh xương `RefSkeleton` của `SKM_Shoes` với `BodyMesh` theo chuỗi xương chân (`foot`, `metatarsal`, `toes`).
2. Hệ thống tự tính ra:
   - **Độ nâng tổng thể (`RootZOffsetCm`):** Nâng `LeaderMesh` lên vừa đủ để gót giày chạm đúng mặt sàn.
   - **Danh sách bù góc xoay xương (`BoneOffsets`):** Chênh lệch góc xoay dạng `Quaternion` cho từng khớp cổ chân/bàn chân/ngón chân.
3. Trong Animation Blueprint (`G9_RTG_ABP`), danh sách `BoneOffsets` được truyền vào node **Control Rig (`CR_PoseOffset`)** chạy sau bước Retarget để giữ chân nhân vật khớp với lòng giày cả khi đứng yên lẫn khi di chuyển.

### Lưu ý cấu hình bắt buộc trong UE 5.8 Control Rig

- **Rig Hierarchy:** `CR_PoseOffset` bắt buộc phải import sẵn bộ xương Genesis 9 vào Rig Hierarchy.
- **Không gian xoay:** Node `Set Rotation - Bone` phải đặt ở **Local Space** và bật **Propagate to Children = True** để mũi bàn chân và ngón chân xoay theo đúng chuỗi phân cấp.
- **Kiểu dữ liệu:** Truyền góc xoay bằng **Quaternion** (tránh Gimbal Lock khi kết hợp với animation đi/chạy).

---

## 5. Contract-Driven Ingestion & Shader Hints

### Đồng bộ Contract từ Unreal Engine

Trước khi phân loại tài sản, pipeline quét trực tiếp Project UE5 để lấy "nguồn chân lý":

- **Master Materials:** Lấy danh sách tham số **Texture**, **Scalar**, và **Vector** thực có trên từng Master Material (như `M_Skin`, `M_Cloth`, `M_Lace`, `M_Hair`, `M_HairCap`, `M_Glass`, `M_PBR_Prop`...).
- **Data Asset Schemas:** Lấy danh sách trường dữ liệu của `PDA_CharacterProfile` và `PDA_WardrobeItem` (bao gồm các giá trị `Enum` của `E_WardrobeSlot` và `Soft Object Reference` tới `OwnerCharacter`).

### Shader Hints cho vật liệu không có Texture

Nhiều phụ kiện từ DAZ (như gọng kính kim loại, tròng kính màu, khuy/khóa kéo) không dùng file ảnh mà chỉnh trực tiếp bằng thông số shader:

- Blender xuất kèm cụm `shader_hints` gọn (`base_color`, `metallic`, `roughness`, `transmission`, `alpha`, `has_alpha_tex`) vào `.meta.json`.
- AI dùng gợi ý này để phân biệt chính xác vật liệu kim loại/nhựa (`M_PBR_Prop`), kính trong suốt (`M_Glass`), hay vải ren (`M_Lace`).
- Với các slot **thiếu texture tương ứng**, hệ thống tự ánh xạ giá trị màu/số sang các tham số `TintColor` / `Tint_Color`, `MetallicScale`, `RoughnessScale` / `Roughness_Scale`, `Opacity` trên Material Instance (tuyệt đối không ghi đè lên slot đã có BaseColor/ORM texture).

---

## 6. Checklist Kỹ Thuật & Đóng Gói Phát Hành (Windows 64-bit / UE 5.8)

1. **Chuẩn hóa UV & Texture khi qua UE 5.8:**
   - Các trang phục 1 tile UV nhưng bị đặt lệch sang ô UDIM (ví dụ `1002`) được dịch về `[0, 1]` và xử lý tên file tạm khi import non-VT để UE5 không tự nhận nhầm thành Virtual Texture UDIM.
   - Xử lý hình xăm / Geoshell bằng cách bake gộp vào bộ texture của Body trước khi đưa sang UE5.
2. **Đóng gói Starter Template sạch cho người dùng cuối:**
   - Chỉ bao gồm `Content/Forgity`, `Config/` và `Plugins/ForgityWardrobe` (giữ `ForgityWardrobe.uplugin` + `Binaries/Win64/` đã biên dịch sẵn cho UE 5.8; lược bỏ thư mục tạm `Intermediate/` để tối ưu dung lượng).
   - Loại bỏ toàn bộ đường dẫn tuyệt đối cá nhân trong cấu hình mẫu để người dùng chọn thư mục làm việc của riêng họ là chạy được ngay.
3. **Ổn định tiến trình Headless trên Windows:**
   - Khi Runner quản lý tiến trình con `UnrealEditor-Cmd.exe` bằng Windows Job Object, tiến trình con cần được phép tách nhóm (`Breakaway`) hợp lệ cho các dịch vụ nền của UE5 (như ZenServer) để tránh hộp thoại cảnh báo khi đóng phiên headless.


---

## 6. Chaos Cloth Dataflow (UE 5.8), Dữ Liệu dForce `.duf` & Kiến Trúc Import 2 Bước

### Phân loại thực dụng (Tối ưu FPS)

- **Đồ ôm sát (`Tight / Bodycon`, áo phông, quần short):** Chạy **100% Bone Skinning thuần (`SetLeaderPoseComponent`)**, `0.00 ms` CPU, không chạy Chaos Cloth để tránh phồng bụng hoặc kẹt capsule khi parkour.
- **Đồ xòe/bay (`Loose / Flowy`, váy xòe, áo choàng):** Chạy **UE 5.8 Chaos Cloth Asset (`CA_*`)** dùng chung khuôn **Dataflow (`DF_*`)** với 3 biến đầu vào (`SimMesh`, `RenderMesh`, `CharacterPhysicsAsset`):
  1. **Blender (`export_sim_cloth_fbx.py`):** Tạo bản `<mesh>_sim.fbx` nhẹ (~1,800–2,500 đỉnh), bake bản đồ `MaxDistance` vào Linear Vertex Color `ForgityClothData`.
  2. **UE 5.8 (`ForgityVertexColorToWeightMap`):** Node C++ đọc kênh R từ `SimMesh` chép vào Weight Map `MaxDistance`, không cần tô cọ thủ công.
  3. **Collision (`AutoFitClothPhysicsAsset`):** Tự động fit `Tapered Capsule` từ đỉnh da Body + tách đôi `pelvis`/`spine3` (có kẹp bề dày trước–sau để không phồng bụng).

### Dữ liệu dForce bị rơi rớt qua Diffeomorphic & cách đọc từ `.duf`

- `import_daz/dforce.py` của Diffeomorphic chỉ giữ lại `dForce Influence` và `dForce Pin`, bỏ qua toàn bộ `Simulation Settings`.
- Trong file `.duf` gốc (`modifier_library → DZ__SPS_* → channels`), mỗi vùng vải (`Belt`, `Straps`, `Top`, `Skirt`) đều lưu đầy đủ: `Density` (GSM, vd `180` = `0.18 kg/m²`), `Dynamics Strength`, `Friction`, `Contraction-Expansion Ratio` (`<= 0.92` cho vùng ôm neo da), `Stretch/Shear/Bend Stiffness`, `Damping`, `Velocity Smoothing`.
- Không thể bê nguyên 1:1 `dForce Influence` sang `MaxDistance` (vì DAZ va chạm bằng toàn bộ tam giác da nên hay tô `1.0` cả ngực và giảm weight ở mép gấu); UE5 cần khóa vùng neo thân trên/sát da = `0.0` và tăng dần đều ra mép gấu.

### Tách luồng Unreal Ingestion (`import_character` → `import_wardrobe`)

- `_ue_import_common.py`: hạ tầng dùng chung (FBX batch import, Texture UDIM/VT/SRGB/`Preserve Area`, Material Instance, PDA schema).
- `import_character.py`: import Body, tạo Skeleton gốc, tự chạy `AutoFitClothPhysicsAsset`, tạo `PDA_CharacterProfile`.
- `import_wardrobe.py`: nhận `skeleton_path` + `physics_asset_path` từ bước Character, import Wardrobe/Hair/Accessory + `BodyMask` + `PDA_WardrobeItem`.
- `bundle_inline.py`: gộp `_ue_import_common.py` thành 1 file độc lập khi xuất bản Cloud Template.
