"""
Forgity Native Guest Runner Script
Executed inside Blender, Unreal Engine, or standalone Python subprocess.
Communicates with Host Rust Daemon via Windows Named Pipe / Unix Domain Socket (NDJSON).
Zero external dependencies (pure Python standard library).
"""
import importlib.abc
import importlib.util
import inspect
import io
import json
import os
import sys
import traceback
from typing import Any, Dict, Optional

# UTF-8 stdout/stderr reconfiguration
if sys.stdout and hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
if sys.stderr and hasattr(sys.stderr, "reconfigure"):
    try:
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass


def get_dcc_info():
    try:
        import bpy
        return "blender", ".".join(map(str, bpy.app.version))
    except ImportError:
        pass
    try:
        import unreal
        return "unreal", "5.x"
    except ImportError:
        pass
    return "python", sys.version.split()[0]


class PipeClient:
    def __init__(self, pipe_path: str):
        self.pipe_path = pipe_path
        self._file = None

    def connect(self):
        # Open Windows Named Pipe in binary read/write unbuffered mode
        self._file = io.open(self.pipe_path, "r+b", buffering=0)

    def send(self, msg: dict):
        if not self._file:
            return
        payload = json.dumps(msg, default=str).encode("utf-8") + b"\n"
        self._file.write(payload)

    def close(self):
        if self._file:
            try:
                self._file.close()
            except Exception:
                pass
            self._file = None


class PipelineHooks:
    """Universal PipelineHooks compatible with Legacy Python Worker scripts."""
    _current_step_execution_id: Optional[str] = None
    _current_step_inputs: Dict[str, Any] = {}
    _current_step_outputs: Dict[str, Any] = {}

    @classmethod
    def set_step_context(cls, step_execution_id: str, inputs: dict):
        cls._current_step_execution_id = step_execution_id
        cls._current_step_inputs = inputs or {}
        cls._current_step_outputs = {}

    @classmethod
    def get_input(cls, key: str, default=None):
        return cls._current_step_inputs.get(key, default)

    @classmethod
    def set_output(cls, key: str, value: Any):
        cls._current_step_outputs[key] = value

    @classmethod
    def get_outputs(cls) -> Dict[str, Any]:
        return cls._current_step_outputs

    @classmethod
    def emit_warning(cls, code: str, message: str):
        clean_code = (code or "WARNING").strip()
        clean_msg = str(message or "").replace("\r", " ").replace("\n", " ").strip()
        print(f"::forgity-warning code={clean_code}:: {clean_msg}", flush=True)


def parse_forgity_warning_line(line: str) -> Optional[tuple[str, str]]:
    """
    Parses structured warning lines emitted to stdout:
      ::forgity-warning code=MAT_FALLBACK:: Falling back to M_PBR_Prop
      ::forgity-warning:: Some warning message
    Returns (code, message) or None.
    """
    stripped = line.strip()
    prefix = "::forgity-warning"
    if not stripped.startswith(prefix):
        return None
    rest = stripped[len(prefix):]
    sep_idx = rest.find("::")
    if sep_idx < 0:
        return None
    header = rest[:sep_idx].strip()
    message = rest[sep_idx + 2:].strip()
    code = "WARNING"
    if header:
        for token in header.split():
            if token.startswith("code="):
                val = token[5:].strip().strip('"').strip("'")
                if val:
                    code = val
    return (code, message or stripped)


class ForgityStdoutInterceptor:
    """Tees step stdout to the original stream while forwarding structured warnings and log lines over IPC."""

    def __init__(self, orig_stream, pipe_client: PipeClient, step_id: str, max_log_lines: int = 500):
        self._orig = orig_stream
        self._client = pipe_client
        self._step_id = step_id
        self._buf = ""
        self._log_count = 0
        self._max_log_lines = max_log_lines

    def write(self, data: str):
        if not data:
            return 0
        try:
            self._orig.write(data)
        except Exception:
            pass
        self._buf += str(data)
        while "\n" in self._buf:
            line, self._buf = self._buf.split("\n", 1)
            self._handle_line(line)
        return len(data)

    def flush(self):
        try:
            self._orig.flush()
        except Exception:
            pass
        if self._buf:
            self._handle_line(self._buf)
            self._buf = ""

    def _handle_line(self, raw_line: str):
        line = raw_line.rstrip("\r")
        if not line.strip():
            return
        parsed_warn = parse_forgity_warning_line(line)
        if parsed_warn:
            code, msg = parsed_warn
            try:
                self._client.send({
                    "type": "step_warning",
                    "step_execution_id": self._step_id,
                    "code": code,
                    "message": msg,
                })
            except Exception:
                pass
        if self._log_count < self._max_log_lines:
            self._log_count += 1
            clipped = line[:400] + ("..." if len(line) > 400 else "")
            try:
                self._client.send({
                    "type": "step_log",
                    "step_execution_id": self._step_id,
                    "stream": "stdout",
                    "line": clipped,
                })
            except Exception:
                pass

    def __getattr__(self, name: str):
        return getattr(self._orig, name)


# Inject PipelineHooks into sys.modules so imported scripts can use:
# 'from lib.pipeline_hooks import PipelineHooks' or 'from pipeline_hooks import PipelineHooks'
import types
hooks_module = types.ModuleType("lib.pipeline_hooks")
hooks_module.PipelineHooks = PipelineHooks
sys.modules["lib.pipeline_hooks"] = hooks_module
sys.modules["pipeline_hooks"] = hooks_module

parent_lib_module = types.ModuleType("lib")
parent_lib_module.pipeline_hooks = hooks_module
parent_lib_module.PipelineHooks = PipelineHooks
sys.modules["lib"] = parent_lib_module


def execute_pure_step(tool_key: str, step_inputs: dict) -> dict:
    """Evaluate inline Pure nodes (Constant, MakeStruct, BreakStruct, Joint) inside the stage."""
    lower_tool = (tool_key or "").lower()

    if ":struct:make:" in lower_tool or lower_tool == "makestruct":
        struct_obj = {
            k: v for k, v in (step_inputs or {}).items()
            if k not in ("exec_in", "exec_out")
        }
        return {"struct_out": struct_obj, "output": struct_obj}

    if ":struct:break:" in lower_tool or lower_tool == "breakstruct":
        src = (
            step_inputs.get("struct_in")
            or step_inputs.get("input")
            or step_inputs.get("target")
            or (next(iter(step_inputs.values())) if step_inputs else {})
        )
        return dict(src) if isinstance(src, dict) else {}

    if lower_tool in ("joint", "local:joint", "merge_array", "mergearray", "concatarray"):
        merged = []
        outputs = {}
        for k in sorted((step_inputs or {}).keys()):
            if k in ("exec_in", "exec_out"):
                continue
            v = step_inputs[k]
            channel_items = []
            if isinstance(v, list):
                channel_items.extend(v)
            elif v is not None:
                channel_items.append(v)
            merged.extend(channel_items)

            lower_k = k.lower()
            out_k = f"out_{lower_k[3:]}" if lower_k.startswith("in_") else f"out_{k}"
            outputs[out_k] = channel_items

        outputs["out_array"] = merged
        outputs["output"] = merged
        return outputs

    if lower_tool.startswith("local:constant:") or lower_tool == "constant":
        def _render_const(val: Any) -> Any:
            if isinstance(val, str):
                rendered = val
                for k, v in (step_inputs or {}).items():
                    if k in ("value", "disk_path", "virtual_path"):
                        continue
                    rendered = (
                        rendered.replace(f"${{{k}}}", "" if v is None else str(v))
                        .replace(f"{{{k}}}", "" if v is None else str(v))
                    )
                return rendered
            if isinstance(val, list):
                return [_render_const(item) for item in val]
            return val

        outputs = {}
        for tmpl_key in ("value", "disk_path", "virtual_path"):
            if tmpl_key in step_inputs and step_inputs[tmpl_key] is not None:
                outputs[tmpl_key] = _render_const(step_inputs[tmpl_key])
        return outputs

    return {}


def resolve_step_inputs(step_inputs: dict, all_step_outputs: dict, resolved_data: dict) -> dict:
    """Resolve final input values for a step by substituting $ref, $file, and $data markers."""
    resolved = {}
    for key, val in (step_inputs or {}).items():
        if isinstance(val, dict):
            # 1. $file or file object representation
            file_info = val.get("$file") if "$file" in val else (val if "url" in val else None)
            if file_info and isinstance(file_info, dict):
                # Check if local_path is already provided
                if file_info.get("local_path"):
                    resolved[key] = str(file_info["local_path"])
                    continue

                url = file_info.get("url")
                filename = file_info.get("filename") or file_info.get("name") or "asset_file"
                hash_val = file_info.get("hash")

                matched_local = None
                # Check runner cache/assets
                if hash_val:
                    for ext_try in ["", ".py", ".fbx", ".obj", ".duf", ".png", ".jpg"]:
                        candidate = os.path.join("cache", "assets", f"{hash_val.lower()}{ext_try}")
                        if os.path.isfile(candidate):
                            matched_local = os.path.abspath(candidate)
                            break
                if not matched_local and filename:
                    candidate = os.path.join("cache", "assets", filename)
                    if os.path.isfile(candidate):
                        matched_local = os.path.abspath(candidate)

                if matched_local:
                    resolved[key] = matched_local
                elif url:
                    # Fallback download
                    try:
                        import urllib.request
                        cache_dir = os.path.join("cache", "assets")
                        os.makedirs(cache_dir, exist_ok=True)
                        dest_path = os.path.join(cache_dir, filename)
                        urllib.request.urlretrieve(url, dest_path)
                        resolved[key] = os.path.abspath(dest_path)
                    except Exception as de:
                        sys.stderr.write(f"WARNING: Could not download asset '{filename}': {de}\n")
                        resolved[key] = filename
                else:
                    resolved[key] = filename
                continue

            elif "$ref" in val:
                ref_str = val["$ref"]
                parts = ref_str.split(".", 1)
                if len(parts) == 2:
                    src_step_id, out_key = parts
                    src_outputs = all_step_outputs.get(src_step_id, {})
                    resolved[key] = src_outputs.get(out_key)
                else:
                    resolved[key] = None
            elif "$data" in val:
                data_key = val["$data"]
                resolved[key] = (resolved_data or {}).get(data_key)
            else:
                resolved[key] = val
        else:
            resolved[key] = val
    return resolved


def apply_input_mappings(step: dict, step_inputs: dict, all_step_outputs: dict) -> dict:
    """Support intra-stage data flow from previous steps in this stage via InputMappings."""
    mappings = step.get("input_mappings", [])
    wire_buckets = {}
    for m in mappings:
        target_pin = m.get("pin_key")
        src_node = m.get("source_node_id")
        src_pin = m.get("source_pin_key")
        if target_pin and src_node and src_pin and src_node in all_step_outputs:
            src_outs = all_step_outputs[src_node]
            resolved_val = None
            found = False
            if src_pin in src_outs and src_outs[src_pin] is not None:
                resolved_val = src_outs[src_pin]
                found = True
            else:
                for out_k, out_v in src_outs.items():
                    if out_k.lower() == src_pin.lower() or out_k.lower().replace("-", "_") == src_pin.lower().replace("-", "_"):
                        if out_v is not None:
                            resolved_val = out_v
                            found = True
                        break
            if found:
                wire_buckets.setdefault(target_pin, []).append(resolved_val)

    for target_pin, vals in wire_buckets.items():
        if len(vals) == 1:
            step_inputs[target_pin] = vals[0]
        else:
            merged = []
            for v in vals:
                if isinstance(v, list):
                    merged.extend(v)
                elif v is not None:
                    merged.append(v)
            step_inputs[target_pin] = merged
    return step_inputs


def call_script_main(module: Any, step_inputs: dict, script_path: str = "") -> Any:
    """
    Call main() or execute() in the step script with arguments mapped to its signature.
    Supports case-insensitive, kebab-case <-> snake_case translation, and auto-casting.
    """
    func = getattr(module, "main", None) or getattr(module, "execute", None)
    if not func:
        return None

    sig = inspect.signature(func)
    kwargs = {}
    has_var_keyword = False

    normalized_inputs = {}
    for k, v in (step_inputs or {}).items():
        normalized_inputs[k] = v
        normalized_inputs[k.lower()] = v
        normalized_inputs[k.lower().replace("-", "_")] = v
        normalized_inputs[k.lower().replace("_", "-")] = v
        normalized_inputs[k.lower().replace(" ", "_")] = v
        normalized_inputs[k.lower().replace(" ", "")] = v

    for name, param in sig.parameters.items():
        if param.kind == inspect.Parameter.VAR_KEYWORD:
            has_var_keyword = True
            continue

        param_norm = name.lower().replace("-", "_")
        val = None
        if name in step_inputs:
            val = step_inputs[name]
        elif param_norm in normalized_inputs:
            val = normalized_inputs[param_norm]
        elif param.default != inspect.Parameter.empty:
            continue
        else:
            raise ValueError(
                f"Missing required param '{name}' for script '{script_path}'. "
                f"Available inputs: {list((step_inputs or {}).keys())}"
            )

        # Auto-cast based on param annotation
        if val is not None and param.annotation != inspect.Parameter.empty:
            ann = param.annotation
            try:
                if ann is float or ann == "float":
                    val = float(val)
                elif ann is int or ann == "int":
                    val = int(val)
                elif ann is bool or ann == "bool":
                    if isinstance(val, str):
                        val = val.lower() in ("true", "1", "yes")
                    else:
                        val = bool(val)
            except Exception:
                pass

        kwargs[name] = val

    if has_var_keyword:
        for k, v in (step_inputs or {}).items():
            if k not in kwargs:
                kwargs[k] = v

    return func(**kwargs)


def purge_blender_orphans():
    try:
        import bpy
        for _ in range(3):
            if hasattr(bpy, 'app') and bpy.app.version >= (3, 0, 0):
                bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
            elif hasattr(bpy, 'ops') and hasattr(bpy.ops, 'outliner'):
                bpy.ops.outliner.orphans_purge()
    except Exception:
        pass


class ForgityInMemoryFinder(importlib.abc.MetaPathFinder, importlib.abc.Loader):
    """
    In-memory Python module finder/loader for bundled Cloud Template helpers.
    Keeps helper source code strictly in RAM (zero disk writes) and cleans up
    sys.meta_path / sys.modules on uninstall for warm resident DCC safety.
    """

    def __init__(
        self,
        helper_modules: Dict[str, str],
        current_executor: str = "",
        virtual_scripts_root: Optional[str] = None,
    ):
        self._modules: Dict[str, tuple[str, str]] = {}
        self._loaded_names: list[str] = []
        self._virtual_root = virtual_scripts_root or ""
        exec_prefix = (current_executor or "").strip().lower()

        # First pass: register all helpers by qualified name and bare stem
        for raw_key, source in (helper_modules or {}).items():
            if not isinstance(raw_key, str) or not isinstance(source, str):
                continue
            norm_key = raw_key.strip().replace("\\", "/").lstrip("/")
            if not norm_key:
                continue
            rel_no_ext = norm_key[:-3] if norm_key.endswith(".py") else norm_key
            dotted = rel_no_ext.replace("/", ".")
            stem = rel_no_ext.rsplit("/", 1)[-1]
            vpath = (
                os.path.join(self._virtual_root, norm_key)
                if self._virtual_root
                else f"<cloud-helper:{norm_key}>"
            )
            self._modules[dotted] = (source, vpath)
            is_preferred = bool(exec_prefix) and norm_key.lower().startswith(f"{exec_prefix}/")
            if stem not in self._modules or is_preferred:
                self._modules[stem] = (source, vpath)

    def install(self):
        if self._modules and self not in sys.meta_path:
            sys.meta_path.insert(0, self)

    def uninstall(self):
        if self in sys.meta_path:
            try:
                sys.meta_path.remove(self)
            except ValueError:
                pass
        for mod_name in self._loaded_names:
            sys.modules.pop(mod_name, None)
        self._loaded_names.clear()

    def find_spec(self, fullname, path=None, target=None):
        entry = self._modules.get(fullname)
        if not entry:
            return None
        _, vpath = entry
        return importlib.util.spec_from_loader(fullname, self, origin=vpath)

    def create_module(self, spec):
        return None

    def exec_module(self, module):
        entry = self._modules.get(module.__name__)
        if not entry:
            raise ImportError(f"Cloud helper module '{module.__name__}' not found")
        source, vpath = entry
        module.__file__ = vpath
        if module.__name__ not in self._loaded_names:
            self._loaded_names.append(module.__name__)
        exec(compile(source, vpath, "exec"), module.__dict__)


def inject_site_packages(site_packages):
    if not site_packages:
        return
    if not os.path.isdir(site_packages):
        raise FileNotFoundError(f"Isolated package cache does not exist: {site_packages}")
    import site
    site.addsitedir(site_packages)
    # addsitedir handles .pth files, but appends the directory by default.
    sys.path[:] = [path for path in sys.path if path != site_packages]
    sys.path.insert(0, site_packages)
    importlib.invalidate_caches()
    print(f"[GuestRunner] Injected isolated site-packages from: {site_packages}", flush=True)


def main():
    pipe_path = os.environ.get("FORGITY_IPC_PIPE")
    task_json_path = os.environ.get("FORGITY_TASK_JSON")

    original_argv = list(sys.argv)

    # Fallback to argv if env vars not provided
    if not pipe_path and len(sys.argv) > 1:
        for i, arg in enumerate(sys.argv):
            if arg == "--pipe" and i + 1 < len(sys.argv):
                pipe_path = sys.argv[i + 1]
            elif arg == "--task" and i + 1 < len(sys.argv):
                task_json_path = sys.argv[i + 1]

    if not pipe_path:
        sys.stderr.write("ERROR: FORGITY_IPC_PIPE environment variable or --pipe argument required.\n")
        sys.exit(1)

    dcc_name, dcc_version = get_dcc_info()
    client = PipeClient(pipe_path)

    try:
        client.connect()
    except Exception as e:
        sys.stderr.write(f"ERROR: Failed to connect to IPC pipe '{pipe_path}': {e}\n")
        sys.exit(2)

    # 1. Send Handshake
    client.send({
        "type": "handshake",
        "dcc_name": dcc_name,
        "dcc_version": dcc_version,
        "pid": os.getpid()
    })

    # 2. Load Task Specification
    task_data = {}
    if task_json_path and os.path.exists(task_json_path):
        try:
            with open(task_json_path, "r", encoding="utf-8") as f:
                task_data = json.load(f)
        except Exception as e:
            sys.stderr.write(f"WARNING: Could not parse task json: {e}\n")

    steps = task_data.get("steps", [])
    resolved_data = task_data.get("resolved_data", {})
    helper_modules = task_data.get("helper_modules") or task_data.get("helperModules") or {}
    virtual_scripts_root = task_data.get("virtual_scripts_root") or task_data.get("virtualScriptsRoot") or ""
    stage_executor = task_data.get("executor") or dcc_name

    # Cache packages take precedence over packages bundled with the DCC.
    try:
        inject_site_packages(task_data.get("site_packages_path"))
    except Exception as error:
        client.send({"type": "stage_completed", "succeeded": False,
                     "error_message": f"Could not inject isolated Python packages: {error}"})
        client.close()
        raise SystemExit(1)

    in_memory_finder = ForgityInMemoryFinder(
        helper_modules=helper_modules,
        current_executor=stage_executor,
        virtual_scripts_root=virtual_scripts_root,
    )
    in_memory_finder.install()

    all_step_outputs = {}
    overall_success = True
    error_msg = None

    print(f"[GuestRunner] Initialized DCC guest session for '{dcc_name}' with {len(steps)} step(s).", flush=True)

    try:
        # 3. Iterate through steps
        for idx, step in enumerate(steps):
            step_id = step.get("step_execution_id", f"step_{idx}")
            step_name = step.get("name") or step_id
            script_path = step.get("script_path")
            script_key = step.get("script_key") or step.get("scriptKey") or ""

            client.send({
                "type": "step_started",
                "step_execution_id": step_id,
                "step_index": idx
            })

            client.send({
                "type": "step_progress",
                "step_execution_id": step_id,
                "status": "Running",
                "progress": 0.5,
                "message": f"Processing step {step_name}..."
            })

            # Resolve inputs ($ref, $data) & intra-stage mappings
            step_inputs_raw = step.get("inputs", {})
            step_inputs = resolve_step_inputs(step_inputs_raw, all_step_outputs, resolved_data)
            step_inputs = apply_input_mappings(step, step_inputs, all_step_outputs)

            PipelineHooks.set_step_context(step_id, step_inputs)

            step_outputs = {}
            step_succeeded = True
            step_err = None
            prev_stdout = sys.stdout
            stdout_interceptor = ForgityStdoutInterceptor(prev_stdout, client, step_id)
            sys.stdout = stdout_interceptor
            try:
                if step.get("step_type") == "pure":
                    try:
                        tool_key = step.get("entry_point") or ""
                        res = execute_pure_step(tool_key, step_inputs)
                        if isinstance(res, dict):
                            step_outputs.update(res)
                        all_step_outputs[step_id] = step_outputs
                        print(f"[GuestRunner] Pure step '{step_name}' completed. Outputs: {list(step_outputs.keys())}", flush=True)
                    except Exception as e:
                        step_succeeded = False
                        step_err = f"{e}\n{traceback.format_exc()}"
                        overall_success = False
                        error_msg = step_err
                        print(f"[GuestRunner] ERROR in pure step '{step_name}': {step_err}", flush=True)
                elif (step.get("inline_source") or step.get("inlineSource")) and isinstance(step.get("inline_source") or step.get("inlineSource"), str) and (step.get("inline_source") or step.get("inlineSource")).strip():
                    inline_source = step.get("inline_source") or step.get("inlineSource")
                    try:
                        import types
                        script_dir = os.path.dirname(os.path.abspath(script_path)) if script_path else ""
                        if script_dir and os.path.isdir(script_dir) and script_dir not in sys.path:
                            sys.path.insert(0, script_dir)
                        if script_path and os.path.isdir(script_dir):
                            resolved_file = script_path
                        elif virtual_scripts_root:
                            norm_skey = script_key.strip().replace("\\", "/").lstrip("/")
                            if norm_skey:
                                if not norm_skey.endswith(".py"):
                                    norm_skey = f"{norm_skey}.py"
                                resolved_file = os.path.join(virtual_scripts_root, norm_skey)
                            else:
                                resolved_file = os.path.join(virtual_scripts_root, stage_executor, f"{step_name}.py")
                        else:
                            resolved_file = f"<cloud:{step_name}>"
                        sys.argv = [resolved_file]
                        module = types.ModuleType(f"cloud_step_{idx}")
                        module.__file__ = resolved_file
                        exec(compile(inline_source, module.__file__, "exec"), module.__dict__)
                        res = call_script_main(module, step_inputs, module.__file__)
                        if isinstance(res, dict):
                            step_outputs.update(res)
                        hook_outs = PipelineHooks.get_outputs()
                        if hook_outs:
                            step_outputs.update(hook_outs)
                        all_step_outputs[step_id] = step_outputs
                        print(f"[GuestRunner] In-RAM Cloud Step '{step_name}' completed. Outputs: {list(step_outputs.keys())}", flush=True)
                    except Exception as e:
                        step_succeeded = False
                        step_err = f"{e}\n{traceback.format_exc()}"
                        overall_success = False
                        error_msg = step_err
                        print(f"[GuestRunner] ERROR in cloud step '{step_name}': {step_err}", flush=True)
                    finally:
                        sys.argv = original_argv
                elif script_path and os.path.exists(script_path):
                    try:
                        # Isolate sys.argv to avoid scripts reading host CLI flags like --pipe
                        sys.argv = [script_path]

                        # Ensure script directory is on sys.path
                        script_dir = os.path.dirname(os.path.abspath(script_path))
                        if script_dir not in sys.path:
                            sys.path.insert(0, script_dir)

                        # Load and execute module dynamically
                        spec = importlib.util.spec_from_file_location(f"step_module_{idx}", script_path)
                        if not spec or not spec.loader:
                            raise ImportError(f"Could not load module spec for script: '{script_path}'")

                        module = importlib.util.module_from_spec(spec)
                        spec.loader.exec_module(module)

                        # Call main() or execute()
                        res = call_script_main(module, step_inputs, script_path)

                        if isinstance(res, dict):
                            step_outputs.update(res)

                        # Also collect any outputs set via PipelineHooks
                        hook_outs = PipelineHooks.get_outputs()
                        if hook_outs:
                            step_outputs.update(hook_outs)

                        all_step_outputs[step_id] = step_outputs

                        print(f"[GuestRunner] Step '{step_name}' completed. Outputs: {list(step_outputs.keys())}", flush=True)

                    except Exception as e:
                        step_succeeded = False
                        step_err = f"{e}\n{traceback.format_exc()}"
                        overall_success = False
                        error_msg = step_err
                        print(f"[GuestRunner] ERROR in step '{step_name}': {step_err}", flush=True)
                    finally:
                        sys.argv = original_argv
                else:
                    step_succeeded = False
                    step_err = f"Script not found at: '{script_path}'"
                    overall_success = False
                    error_msg = step_err
                    print(f"[GuestRunner] ERROR: {step_err}", flush=True)
            finally:
                stdout_interceptor.flush()
                sys.stdout = prev_stdout

            purge_blender_orphans()

            client.send({
                "type": "step_completed",
                "step_execution_id": step_id,
                "succeeded": step_succeeded,
                "outputs": step_outputs,
                "error_message": step_err
            })

            if not step_succeeded:
                break
    finally:
        in_memory_finder.uninstall()

    # 4. Finish Stage
    client.send({
        "type": "stage_completed",
        "succeeded": overall_success,
        "error_message": error_msg
    })

    client.close()

    if not overall_success:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
