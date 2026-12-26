# Runner & Forgity Workspace Pipeline Scripts Rules

Quy tắc áp dụng bắt buộc khi xây dựng, mở rộng hoặc sửa đổi:
- **Hạ tầng Native Rust Runner (`runner/`)** trong repo hạ tầng `d:\FullStack\Automation\runner\`.
- **Thư mục làm việc Forgity Workspace tách biệt** tại **`D:\Games\Forgity Workspace\Local Daz To Unreal\`** (chứa `pipeline-scripts/`, `pipelines/`, `contracts.yaml`, `.forgity/`).

> [!IMPORTANT]
> Thư mục làm việc (`pipeline-scripts/`, `pipelines/`, `contracts.yaml`) đã được **tách biệt hoàn toàn khỏi repo hạ tầng tool pipeline** (`d:\FullStack\Automation\`). Tuyệt đối **KHÔNG** tạo mới `pipeline-scripts/` bên trong `d:\FullStack\Automation\`. Mọi script nghiệp vụ DCC/Python mới hoặc chỉnh sửa đều đặt tại `D:\Games\Forgity Workspace\Local Daz To Unreal\pipeline-scripts\`.

---

## 1. Môi Trường Thực Thi & Kiến Trúc Phân Tầng

Hệ thống đã **khai tử hoàn toàn Python Worker Daemon** cũ và chuyển sang kiến trúc **Native Rust Host Daemon** kết hợp **Single Guest Script Injection**:

1. **Tầng Host Daemon (Native Rust Daemon)** tại `runner/`:
   - Được biên dịch thành binary độc lập nhẹ ~6MB (`forgity-runner.exe`).
   - Quản lý vòng đời tiến trình con qua **Windows Job Object** (`JobObject::create()`), đảm bảo khi hủy task (cancel) hoặc daemon tắt thì toàn bộ DCC subprocess (Blender, Unreal) bị dập tắt ngay lập tức mà không rò rỉ tiến trình mồ côi (orphan process).
   - Giao tiếp hai chiều thời gian thực với subprocess bằng **Windows Named Pipe IPC** (`\\.\pipe\forgity-ipc-{stage_id}`) với giao thức NDJSON.
   - Kết nối RabbitMQ nhận `StageTaskMessage`, stream tiến độ `StepProgressMessage` và trả về `StageResultMessage`.
   - Lưu trữ và streaming file trực tiếp lên/xuống MinIO/S3 (zero-RAM piped chunking).

2. **Tầng Guest Script (Single Universal Guest Runner)** tại `runner/scripts/stage_runner_guest.py`:
   - Được nhúng trực tiếp (embed) vào binary Rust thông qua macro `include_str!`.
   - Hoạt động đa hình tự thích ứng theo engine (Blender 4.x, Unreal Engine 5.x, Python thuần).
   - Tự động nạp context `PipelineHooks`, map tham số hàm `main()` / `execute()`, chuyển đổi kebab-case / snake_case, và giải quyết pin `$file`, `$ref`, `$data`.

3. **Kho Script Nghiệp Vụ (Pipeline Scripts Library — Tách Biệt Khỏi Repo Hạ Tầng)** tại **`D:\Games\Forgity Workspace\Local Daz To Unreal\pipeline-scripts\`**:
   - Được tổ chức **hoàn toàn phẳng** theo Executor:
     - `pipeline-scripts/blender/`: Toàn bộ script chạy trong Blender (Diffeomorphic import, bake, export FBX, hair conversion, inspect scene, merge materials, prepare wardrobe...).
     - `pipeline-scripts/unreal/`: Script import skeletal mesh/character/wardrobe, inspect game contracts, setup starter template...
     - `pipeline-scripts/ai/`: Script phân tích vai trò `classify_mesh_types.py`, `classify_character_manifest.py`.
     - `pipeline-scripts/presets/`: Các preset cấu hình chuyển giao FBX / DAZ (`daz.easy_import_daz`, `export_scene.fbx`).
     - `pipeline-scripts/tests/`: Bộ unit/integration test cho pipeline scripts.
   - Cùng cấp tại `D:\Games\Forgity Workspace\Local Daz To Unreal\` là `pipelines/` (`master/`, `components/`), `contracts.yaml`, và `.forgity/` (`workspace.db`, `workspace.json`).
   - Toàn bộ thư mục làm việc này độc lập hoàn toàn với repo hạ tầng `d:\FullStack\Automation\` và Runner binary.

---

## 2. Quy Tắc Bất Di Bất Dịch Về Guest Runner

- **TUYỆT ĐỐI KHÔNG xóa hoặc sửa bừa bãi** file [runner/scripts/stage_runner_guest.py](file:///d:/FullStack/Automation/runner/scripts/stage_runner_guest.py).
- **Zero External Dependencies:** File này phải chạy được trên môi trường Python nhúng sạch nhất (chỉ dùng Python standard library `importlib`, `inspect`, `io`, `json`, `os`, `sys`). Tuyệt đối không thêm thư viện thứ ba (`requests`, `pydantic`, `aiohttp`...).
- **Dọn rác bộ nhớ engine:**
  - Với **Blender**: Gọi `purge_blender_orphans()` sau mỗi step để dọn sạch unused datablocks/meshes, tránh phình RAM.
  - Với **Unreal Engine**: Gọi `unreal.SystemLibrary.collect_garbage()` nếu cần giải phóng UObjects.

---

## 3. Quy Chuẩn Quản Trị Bộ Nhớ Đệm & Lưu Trữ (Cache & Clean)

- Thư mục cache runtime nằm tại `runner/cache/` (hoặc `%LOCALAPPDATA%/Forgity/` / `%USERPROFILE%/.automation-runner/`):
  - `cache/assets/`: Content-Addressable Storage (CAS) lưu file nhị phân tải từ S3 theo SHA-256 hash.
  - `cache/scripts/`: Script tải từ Studio.
  - `cache/python-packages/`: Thư mục lưu trữ isolated Python dependencies tải qua `pip install --target`.
  - `temp/`: Thư mục làm việc tạm của từng stage (`temp/{stage_id}`).
  - `logs/`: Nhật ký thực thi của runner.
- **Lệnh dọn dẹp:** Sử dụng lệnh CLI chuẩn:
  - `forgity-runner clean`: Dọn toàn bộ `temp/` và các log cũ hơn 7 ngày.
  - `forgity-runner clean --all`: Xóa sạch cả toàn bộ `cache/assets/`, `cache/scripts/` và `cache/python-packages/`.

---

## 4. Biên Dịch & Kiểm Thử Runner Rust

- Khi chỉnh sửa code trong `runner/src/`:
  - Kiểm tra compile: `cargo check` bên trong thư mục `runner/`.
  - Build release binary: `cargo build --release` ➔ sinh file `runner/target/release/forgity-runner.exe`.

---

## 5. Quy Chuẩn Kho Scripts Nghiệp Vụ (`D:\Games\Forgity Workspace\Local Daz To Unreal\pipeline-scripts\`): Dumb Executor & Palette SSOT

1. **Tuyệt Đối Tuân Thủ Mental Model "Palette SSOT vs Dumb Executor":**
   - Script thực thi (ví dụ: `import_character_wardrobe.py`, `bake_mesh.py`, `export_fbx.py`) là **thợ cơ học thuần túy (Dumb Executor)**.
   - Toàn bộ tham số kỹ thuật (`TC_*`, `sRGB`, `VT`, đường dẫn `package_path` của Schema/Skeleton, danh sách Tags) **BẮT BUỘC** phải được định nghĩa từ **Palette (Contracts do `inspect_game_contracts.py` trích xuất)** và được ánh xạ qua **Manifest do AI phân loại**.
   - Executor chỉ nhận `manifest` và `contracts` để thao tác từng bước cơ học.

2. **Các "Lằn Ranh Đỏ" Bị Nghiêm Cấm Trong Pipeline Scripts:**
   - **CẤM Suy Đoán Bằng Regex (Zero Heuristic Regex):** Không tự viết regex để đoán chuỗi, đoán tên slot, đổi camelCase sang snake_case để thử vận may.
   - **CẤM Tự Bới Cây Thư Mục (Zero Filesystem Hunting):** Không tự viết vòng lặp `os.walk` hay leo ngược cây thư mục tìm file `.uproject` / `.ini`. Mọi đường dẫn phải do Runner hoặc Contract cung cấp tường minh.
   - **CẤM Bù Đắp Sai Sót Ở Hạ Nguồn (Zero Downstream Patching):** Nếu thiếu dữ liệu (ví dụ không tìm thấy Skeleton hay Schema), PHẢI báo lỗi rõ ràng hoặc dừng lại (Fail-Fast), KHÔNG ĐƯỢC tự bịa danh sách folder candidate để mò mẫm. Lỗi thiếu dữ liệu phải được giải quyết ở khâu Inspect/Manifest thượng nguồn.
   - **Độc Lập Về Trách Nhiệm (Single Responsibility):** Script import chỉ import; không kiêm nhiệm việc phân tích file `.ini`, không kiêm nhiệm việc tự sinh schema.
   - **Quy Chuẩn Import Helper & Presets Cho Cloud Templates (BL-064):** Cho phép dùng câu lệnh tĩnh `import <helper>` hoặc `from <helper> import ...` (cùng thư mục hoặc trong `pipeline-scripts/`) và đọc tệp cấu hình tương đối từ `../presets/<file>` — `template_manifest.rs` sẽ quét đệ quy để đóng gói kèm, và `stage_runner_guest.py` nạp helper in-memory qua `ForgityInMemoryFinder` (`sys.meta_path`) kết hợp preset sandbox tạm. Tuyệt đối **KHÔNG** dùng dynamic path import (`importlib.util.spec_from_file_location`, `importlib.import_module` bằng biến runtime) vì scanner tĩnh không thể phân giải.

3. **Quy Chuẩn Thiết Kế Pin & Bắt Buộc Giải Trình Tính Tất Yếu (Pin Justification & Hygiene Rule):**
   - **Bắt buộc giải trình trong docstring:** Mọi Input Pin và Output Pin của hàm `main()` PHẢI được ghi chú rõ ràng: Kiểu dữ liệu, Mục đích và Tính tất yếu (tại sao bắt buộc phải có pin này mà không thể suy ra từ convention).
   - **CẤM Rác Pin & Pass-through Pin (Zero Pin Pollution):** Tuyệt đối cấm nhận một biến ở Input rồi lại trả về chính biến đó ở Output dictionary (như nhận `contracts` rồi trả về `contracts`). Canvas không phải là ống dẫn pass-through bừa bãi.
   - **CẤM Trivial Primitive Spam:** Không mở pin cho các chuỗi primitive vụn vặt (`character_name`, `character_tag`, `destination_folder`...) khi chúng hoàn toàn có thể tự infer từ tên file FBX hoặc quy ước cấu trúc thư mục của dự án.
   - **Bắt buộc 100% Type Hints:** Toàn bộ tham số của hàm `main()` bắt buộc phải có chú thích kiểu (`str`, `List[str]`, `Dict[str, Any]`, v.v.).
   - **Quy Chuẩn AST Pin Discovery (Bắt buộc để `Rescan Disk` nhận đúng Pin):**
     - **Output Pins tường minh:** Câu lệnh `return { ... }` của `main()` **BẮT BUỘC** phải liệt kê từng key string literal tường minh (`return {"body_mesh": ..., "wardrobe_items": ...}`). Tuyệt đối không dùng `return {**res}` hay `return res` vì bộ phân tích AST tĩnh của Node Palette sẽ không thấy Output Pins.
     - **Input Pin đúng kiểu 1-1:** Tham số chính của `main()` phải dùng đúng kiểu dữ liệu mong muốn khi nối dây trên Canvas (ví dụ `fbx_files: List[str]` cho mảng, `target_object: str` cho 1 object). **Không dùng `Union[Dict[...], List[...], str]`** làm type hint chính của pin vì AST analyzer sẽ nhận nhầm thành Dict/Map; nếu cần tương thích ngược với input cũ thì đọc qua `**kwargs`.
   - **Sidecar Metadata thay cho Map/Manifest cồng kềnh giữa các Stage:**
     - Các script export tài sản ra đĩa (ví dụ `export_fbx.py`) nên ghi kèm file sidecar `<stem>.meta.json` nằm cạnh file xuất và truyền `List[str]` đường dẫn file (`exported_files`) sang stage sau, thay vì truyền dict/map metadata lớn qua pin IPC.
     - Script tiêu thụ chỉ đọc sidecar của đúng danh sách file được truyền vào (không quét mù cả thư mục để tránh dính file cũ trên đĩa).
   - **An toàn cho tác vụ nặng (No Blind Scene Fallback):**
     - Các script nặng/biến đổi scene như `bake_mesh.py` tuyệt đối không fallback sang "tự lấy toàn bộ mesh đang visible trong scene" khi thiếu hoặc sai `target_object` — phải raise lỗi rõ ràng.

4. **Nghiệm Thu Bắt Buộc Qua Bộ Test / Script Harness:**
   - Trước khi báo cáo hoàn tất việc tạo mới hoặc sửa đổi bất kỳ script nào trong `D:\Games\Forgity Workspace\Local Daz To Unreal\pipeline-scripts\`, Agent **BẮT BUỘC** phải chạy kiểm tra tương ứng (pytest / script harness nếu có tại `D:\Games\Forgity Workspace\Local Daz To Unreal\pipeline-scripts\tests\`) và xác minh dry-run thực tế với engine đích (Blender / Unreal / Python).


