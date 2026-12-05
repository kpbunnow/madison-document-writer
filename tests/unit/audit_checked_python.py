"""Strict checking of actual helper interfaces, including wrong-call and wrong-result probes."""

import ast
import configparser
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
CONFIG = ROOT / "tools/mypy.ini"


def check(*files):
    return subprocess.run(
        [sys.executable, "-m", "mypy", "--config-file", str(CONFIG), *map(str, files)],
        cwd=ROOT,
        capture_output=True,
        encoding="utf-8",
    )


class CheckedPython(unittest.TestCase):
    def test_actual_interfaces_compile_strictly_without_escape_hatches(self):
        config = configparser.ConfigParser()
        config.read(CONFIG, encoding="utf-8")
        self.assertTrue(config.getboolean("mypy", "strict"))
        self.assertTrue(config.getboolean("mypy", "disallow_any_explicit"))
        self.assertTrue(config.getboolean("mypy", "disallow_any_unimported"))
        for relative in config.get("mypy", "files").split(","):
            path = ROOT / relative.strip()
            text = path.read_text(encoding="utf-8")
            self.assertFalse(path.with_suffix(".pyi").exists(), "check the maintained implementation, not a shadow stub")
            self.assertNotRegex(text, r"#\s*type:\s*ignore")
            tree = ast.parse(text)
            self.assertFalse(any(isinstance(n, ast.Name) and n.id == "Any" for n in ast.walk(tree)))
            self.assertFalse(
                any(
                    isinstance(n, ast.Call)
                    and (isinstance(n.func, ast.Name) and n.func.id == "cast" or isinstance(n.func, ast.Attribute) and n.func.attr == "cast")
                    for n in ast.walk(tree)
                )
            )
        result = check()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_wrong_calls_and_results_are_rejected_at_the_caller(self):
        probes = {
            "proof_token": ("from helper_session import status_proof\nstatus_proof(3, 'challenge')\n", "arg-type"),
            "proof_challenge": ("from helper_session import status_proof\nstatus_proof('token', 3)\n", "arg-type"),
            "private_file": ("from helper_session import check_private\ncheck_private('session.json')\n", "arg-type"),
            "session_folder": ("from helper_session import prepare\nprepare('token', [])\n", "arg-type"),
            "json_body": ("from json_numbers import finite_json\nfinite_json(3, 'bad number')\n", "arg-type"),
            "json_result": ("from json_numbers import finite_json\nvalue: str = finite_json('{}', 'bad number')\n", "assignment"),
            "resource_name": ("from runtime_paths import resource\nresource(3)\n", "arg-type"),
            "window_flags": ("from runtime_paths import no_window\nflags: str = no_window()\n", "assignment"),
        }
        good = "from helper_session import status_proof\nfrom json_numbers import finite_json, finite_values\nfrom runtime_paths import no_window, resource\nfrom pathlib import Path\nproof: str = status_proof('token', 'challenge')\nvalue: object = finite_json('{}', 'bad number')\nfinite: bool = finite_values(value)\nflags: int = no_window()\npath: Path = resource('calendar_policy.json')\n"
        with tempfile.TemporaryDirectory(prefix="dw-python-contracts-") as folder:
            directory = Path(folder)
            valid = directory / "valid_calls.py"
            valid.write_text(good, encoding="utf-8")
            paths = []
            for name, (body, _) in probes.items():
                path = directory / (name + ".py")
                path.write_text(body, encoding="utf-8")
                paths.append(path)
            result = check(valid, *paths)
            self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
            self.assertNotIn(str(valid) + ":", result.stdout, "ordinary valid calls remain accepted")
            for path in paths:
                code = probes[path.stem][1]
                self.assertRegex(result.stdout, re.escape(str(path)) + r":\d+: error: [^\n]+\[" + code + r"\]", path.name)

    def test_windows_platform_interfaces_also_compile(self):
        result = check("--platform", "win32")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main()
