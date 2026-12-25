import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parents[1]
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import stage_runner_guest as guest


class TestInMemoryHelpersAndPresets(unittest.TestCase):
    def test_in_memory_finder_loads_transitive_helpers_and_cleans_up(self):
        helpers = {
            "unreal/_ue_import_common.py": (
                "import _ue_lowlevel\n"
                "def compute_tag(name): return f'UE_{name}_{_ue_lowlevel.MAGIC}'\n"
            ),
            "unreal/_ue_lowlevel.py": "MAGIC = 77\n",
        }
        finder = guest.ForgityInMemoryFinder(
            helper_modules=helpers,
            current_executor="unreal",
            virtual_scripts_root="",
        )
        finder.install()
        try:
            import _ue_import_common  # type: ignore

            self.assertEqual(_ue_import_common.compute_tag("Hero"), "UE_Hero_77")
            self.assertIn("_ue_import_common", sys.modules)
            self.assertIn("_ue_lowlevel", sys.modules)
        finally:
            finder.uninstall()

        self.assertNotIn(finder, sys.meta_path)
        self.assertNotIn("_ue_import_common", sys.modules)
        self.assertNotIn("_ue_lowlevel", sys.modules)

    def test_in_memory_finder_prefers_current_executor_on_name_collision(self):
        helpers = {
            "blender/shared_util.py": "SOURCE = 'blender'\n",
            "unreal/shared_util.py": "SOURCE = 'unreal'\n",
        }
        finder = guest.ForgityInMemoryFinder(
            helper_modules=helpers,
            current_executor="unreal",
        )
        finder.install()
        try:
            import shared_util  # type: ignore

            self.assertEqual(shared_util.SOURCE, "unreal")
        finally:
            finder.uninstall()

    def test_inline_source_imports_helper_and_reads_relative_preset(self):
        with tempfile.TemporaryDirectory() as tmp:
            sandbox = Path(tmp) / "sandbox"
            presets_dir = sandbox / "presets"
            presets_dir.mkdir(parents=True)
            (presets_dir / "hair_physics_presets.json").write_text(
                json.dumps({"presets": {"short": {"stiffness": 0.9}}}),
                encoding="utf-8",
            )

            helpers = {
                "unreal/_ue_import_common.py": (
                    "import json, os\n"
                    "def load_short_stiffness():\n"
                    "    p = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'presets', 'hair_physics_presets.json'))\n"
                    "    with open(p, 'r', encoding='utf-8') as f:\n"
                    "        return json.load(f)['presets']['short']['stiffness']\n"
                )
            }
            entry_source = (
                "import json, os\n"
                "from _ue_import_common import load_short_stiffness\n"
                "def main():\n"
                "    p = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'presets', 'hair_physics_presets.json'))\n"
                "    with open(p, 'r', encoding='utf-8') as f:\n"
                "        direct = json.load(f)['presets']['short']['stiffness']\n"
                "    return {'direct': direct, 'via_helper': load_short_stiffness()}\n"
            )

            finder = guest.ForgityInMemoryFinder(
                helper_modules=helpers,
                current_executor="unreal",
                virtual_scripts_root=str(sandbox),
            )
            finder.install()
            try:
                import types

                mod = types.ModuleType("cloud_step_test")
                mod.__file__ = os.path.join(str(sandbox), "unreal", "import_hair_groom.py")
                exec(compile(entry_source, mod.__file__, "exec"), mod.__dict__)
                out = guest.call_script_main(mod, {}, mod.__file__)
                self.assertEqual(out, {"direct": 0.9, "via_helper": 0.9})
            finally:
                finder.uninstall()

            self.assertNotIn("_ue_import_common", sys.modules)


if __name__ == "__main__":
    unittest.main()
