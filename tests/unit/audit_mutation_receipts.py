"""Public mutation receipts refuse stale, conflicting, inconsistent and interrupted evidence."""

import copy
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import run_mutmut as runner

ROOT = Path(__file__).resolve().parents[2]
MODULE = "pricing_amounts"
GROUPS = {"core": {"minimum": 80, "files": ["helper/pricing_amounts.py"], "tests": []}}


class Receipts(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.folder = Path(self.temp.name)
        self.provenance = runner.evidence.context(ROOT)
        results = {f"{MODULE}.x_rule__mutmut_{n}": "killed" if n < 9 else "survived" for n in range(10)}
        modules = runner.module_scores(GROUPS, results, {"helper/pricing_amounts.py"})
        self.valid = json.loads(json.dumps(runner.evidence.envelope(modules, "base", True, self.provenance)))

    def combine(self, report=None):
        (self.folder / "module.json").write_text(json.dumps(report or self.valid), encoding="utf-8")
        return runner.combine(self.folder, [MODULE], GROUPS, self.provenance, "base")

    def test_valid_receipt_reapplies_the_current_policy(self):
        modules, base = self.combine()
        self.assertEqual(base, "base")
        self.assertEqual(modules[MODULE]["score"], 90)
        self.assertTrue(modules[MODULE]["blocking"])
        self.assertTrue(runner.verdict(modules))

    def test_rounded_display_does_not_relax_a_minimum_or_floor(self):
        below = runner.status_score("core", GROUPS["core"], MODULE, {"killed": 7996, "survived": 2004})
        self.assertEqual(below["score"], 80)
        self.assertFalse(below["passed"])
        floor = {**GROUPS["core"], "floors": {MODULE: 65.2}}
        below = runner.status_score("core", floor, MODULE, {"killed": 6516, "survived": 3484})
        self.assertEqual(below["score"], 65.2)
        self.assertFalse(below["passed"])
        self.assertTrue(runner.status_score("core", GROUPS["core"], MODULE, {"killed": 4, "survived": 1})["passed"])

    def test_source_configuration_toolchain_run_and_scope_must_match(self):
        for field in ("sourceCommit", "verifiedInputsSha256", "configurationSha256", "sourceClean", "run", "toolchain", "base", "status"):
            report = copy.deepcopy(self.valid)
            if field in ("base", "status"):
                report[field] = "other"
            else:
                report["evidence"][field] = "other"
            with self.subTest(field=field), self.assertRaisesRegex(ValueError, "mismatch|incomplete"):
                self.combine(report)

    def test_counts_policy_fields_and_verdict_cannot_be_laundered(self):
        replacements = {"blocking": False, "minimum": 1, "required": 1, "group": "workflow", "score": 100, "scored": 1, "passed": False}
        for field, value in replacements.items():
            report = copy.deepcopy(self.valid)
            report["modules"][MODULE][field] = value
            with self.subTest(field=field), self.assertRaisesRegex(ValueError, "inconsistent"):
                self.combine(report)
        report = copy.deepcopy(self.valid)
        report["passed"] = False
        with self.assertRaisesRegex(ValueError, "verdict"):
            self.combine(report)
        for count in (-1, True, 1.5):
            report = copy.deepcopy(self.valid)
            report["modules"][MODULE]["counts"]["killed"] = count
            with self.subTest(count=count), self.assertRaisesRegex(ValueError, "counts"):
                self.combine(report)
        report = copy.deepcopy(self.valid)
        report["modules"][MODULE]["notKilled"] = []
        with self.assertRaisesRegex(ValueError, "survivor"):
            self.combine(report)

    def test_duplicate_receipts_are_refused_instead_of_overwriting(self):
        (self.folder / "duplicate.json").write_text(json.dumps(self.valid), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "duplicate"):
            self.combine()

    def test_workflow_and_frozen_tool_changes_select_the_full_catalog(self):
        _, groups = runner.configuration()
        everything = [p for group in groups.values() for p in group["files"]]
        for changed in (".github/workflows/mutation-testing.yml", "requirements-dev.txt", "tools/mutation_evidence.py"):
            self.assertEqual(runner.selected_files(groups, {changed}), everything, changed)

    def test_failed_rerun_invalidates_the_previous_success(self):
        target = self.folder / "result.json"
        target.write_text(json.dumps(self.valid), encoding="utf-8")
        failed = type("Failed", (), {"returncode": 1, "stdout": "", "stderr": "controlled baseline failure"})()
        with (
            patch.object(runner, "stage", return_value=self.folder),
            patch.object(runner, "mutmut", return_value=failed),
            self.assertRaisesRegex(SystemExit, "trustworthy"),
        ):
            runner.main(["--module", MODULE, "--json", str(target)])
        refused = json.loads(target.read_text(encoding="utf-8"))
        self.assertFalse(refused["passed"])
        self.assertEqual(refused["status"], "running")
        with self.assertRaisesRegex(ValueError, "incomplete"):
            self.combine(refused)

    def test_changed_generated_or_staged_bytes_are_not_the_same_input(self):
        root = self.folder / "fixture"
        for name in ("tools", "build/generated", "build/dist", "helper/vendor"):
            (root / name).mkdir(parents=True, exist_ok=True)
        manifest = {"deploy": {"rule.py": "helper/rule.py"}, "release": "synthetic"}
        (root / "tools/runtime-manifest.template.json").write_text(json.dumps(manifest), encoding="utf-8")
        (root / "version.json").write_text("{}", encoding="utf-8")
        path = root / "build/generated/runtime-manifest.json"
        path.write_text(json.dumps(manifest), encoding="utf-8")
        (root / "helper/rule.py").write_text("RULE = 1", encoding="utf-8")
        html = root / "build/dist/page.html"
        html.write_text("<p>first</p>", encoding="utf-8")
        first = runner.evidence.runtime_inputs(root)
        html.write_text("<p>different</p>", encoding="utf-8")
        self.assertNotEqual(runner.evidence.runtime_inputs(root), first)
        path.write_text(json.dumps({**manifest, "deploy": {"rule.py": "version.json"}}), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "runtime manifest"):
            runner.evidence.runtime_inputs(root)
        stage = self.folder / "staged"
        stage.mkdir()
        (stage / "rule.py").write_text("CHANGED = 1", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "staged helper bytes"):
            runner.evidence.check_stage(stage, first["deployment"])

    def test_unsupported_engine_and_invalid_budgets_refuse_before_spawning(self):
        with patch.object(runner.os, "name", "nt"), patch.object(runner.subprocess, "Popen") as spawn:
            with self.assertRaisesRegex(RuntimeError, "POSIX"):
                runner.mutmut(self.folder, "run", budget=1)
            spawn.assert_not_called()
        for args in (["--time-budget", "0"], ["--time-budget", "nan"], ["--time-budget", "inf"], ["--max-children", "0"]):
            with self.subTest(args=args), self.assertRaises(SystemExit):
                runner.main(args)

    def test_report_output_cannot_replace_maintained_source(self):
        protected = self.folder / "version.json"
        protected.write_text('{"kept":"synthetic source"}', encoding="utf-8")
        before = protected.read_bytes()
        with patch.object(runner, "ROOT", self.folder), self.assertRaisesRegex(ValueError, "maintained source"):
            runner.main(["--module", MODULE, "--json", str(protected)])
        self.assertEqual(protected.read_bytes(), before)


if __name__ == "__main__":
    unittest.main()
