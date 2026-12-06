"""The mutmut runner's configuration checks, staging, scoring and gate decision, without running mutmut."""

import json
import tempfile
import tomllib
import unittest
from pathlib import Path
from typing import ClassVar
from unittest.mock import patch

import run_mutmut as runner
import yaml

ROOT = Path(__file__).resolve().parents[2]


def results(module, **counts):
    found, number = {}, 0
    for status, count in counts.items():
        for _ in range(count):
            number += 1
            found[f"{module}.x_rule__mutmut_{number}"] = status.replace("_", " ")
    return found


class Configuration(unittest.TestCase):
    def write(self, folder, text):
        (folder / "helper").mkdir(exist_ok=True)
        (folder / "tests").mkdir(exist_ok=True)
        for name in ("helper/rule.py", "helper/other.py", "tests/audit_rule.py"):
            (folder / name).write_text("", encoding="utf-8")
        (folder / "pyproject.toml").write_text(text, encoding="utf-8")

    def test_the_repository_configuration_names_existing_helper_modules_once(self):
        table, groups = runner.configuration()
        self.assertTrue(table["mutate_only_covered_lines"])
        self.assertEqual(groups["core"]["minimum"], 80)
        self.assertTrue(groups["core"].get("blocking", True))
        self.assertEqual(groups["workflow"]["minimum"], 70)
        self.assertFalse(groups["workflow"]["blocking"])
        for name in ("helper/pricing_amounts.py", "helper/cash_validation.py", "helper/citation_disposition.py"):
            self.assertIn(name, groups["core"]["files"])
        for excluded in ("helper/server.py", "helper/store_files.py", "helper/helper_logging.py", "helper/case_lookup.py"):
            self.assertFalse(any(excluded in g["files"] for g in groups.values()), excluded)

    def test_the_workflow_runs_for_exactly_the_grouped_files_their_tests_and_the_run_inputs(self):
        workflow = yaml.load((ROOT / ".github/workflows/mutation-testing.yml").read_text(encoding="utf-8"), Loader=yaml.BaseLoader)
        _, groups = runner.configuration()
        expected = {p for g in groups.values() for p in g["files"] + g["tests"]} | set(runner.RUN_INPUTS)
        self.assertEqual(set(workflow["on"]["pull_request"]["paths"]), expected | {".github/workflows/mutation-testing.yml"})
        job = workflow["jobs"]["mutation"]
        commands = "\n".join(step.get("run", "") for step in job["steps"])
        self.assertIn('--changed-from "$BASE_SHA"', commands)
        self.assertIn('--summary "$GITHUB_STEP_SUMMARY"', commands)
        self.assertNotIn("${{", commands, "pull request data reaches the shell only through the environment")
        self.assertEqual(workflow["permissions"], {"contents": "read"})
        checkout = next(s for s in job["steps"] if s.get("uses", "").startswith("actions/checkout@"))
        self.assertEqual(checkout["with"]["fetch-depth"], "0", "the base commit must be present to compare against")
        self.assertEqual(checkout["with"]["persist-credentials"], "false")

    def test_bad_groups_are_refused(self):
        group = '[tool.mutmut.groups.core]\nminimum = {minimum}\nfiles = {files}\ntests = ["tests/audit_rule.py"]\n{extra}'
        cases = {
            "no groups": ("[tool.mutmut]\n", "at least one group"),
            "minimum above 100": (group.format(minimum=101, files='["helper/rule.py"]', extra=""), "percentage"),
            "zero minimum": (group.format(minimum=0, files='["helper/rule.py"]', extra=""), "percentage"),
            "missing file": (group.format(minimum=80, files='["helper/missing.py"]', extra=""), "existing repository file"),
            "not a helper module": (group.format(minimum=80, files='["tests/audit_rule.py"]', extra=""), "helper modules"),
            "text blocking flag": (group.format(minimum=80, files='["helper/rule.py"]', extra='blocking = "no"\n'), "true or false"),
            "a file in two groups": (
                group.format(minimum=80, files='["helper/rule.py"]', extra="")
                + group.replace("core", "workflow").format(minimum=70, files='["helper/rule.py"]', extra=""),
                "more than one group",
            ),
        }
        for label, (text, message) in cases.items():
            with self.subTest(label), tempfile.TemporaryDirectory() as folder:
                self.write(Path(folder), "[tool.mutmut]\n" + text if text.startswith("[tool.mutmut.groups") else text)
                with self.assertRaisesRegex((ValueError, TypeError, KeyError), message):
                    runner.configuration(Path(folder))


class Scoring(unittest.TestCase):
    GROUPS: ClassVar[dict] = {
        "core": {"minimum": 80, "files": ["helper/rule.py"], "tests": []},
        "workflow": {"minimum": 70, "blocking": False, "files": ["helper/other.py"], "tests": []},
    }

    def test_the_score_counts_detected_over_scored_and_leaves_uncovered_lines_out(self):
        found = results("rule", killed=7, segfault=1, survived=1, timeout=1, no_tests=5)
        report = runner.group_scores(self.GROUPS, found, {"helper/rule.py"})
        self.assertEqual(list(report), ["core"], "a group with no changed file is not reported")
        core = report["core"]
        self.assertEqual((core["scored"], core["score"]), (10, 80.0))
        self.assertTrue(core["passed"], "exactly the minimum passes")
        self.assertEqual(len(core["notKilled"]), 7)

    def test_below_the_minimum_or_an_incomplete_run_fails(self):
        below = runner.group_scores(self.GROUPS, results("rule", killed=79, survived=21), {"helper/rule.py"})["core"]
        self.assertEqual(below["score"], 79.0)
        self.assertFalse(below["passed"])
        unchecked = runner.group_scores(self.GROUPS, results("rule", killed=10, not_checked=1), {"helper/rule.py"})["core"]
        self.assertEqual(unchecked["unexpectedStatuses"], ["not checked"])
        self.assertFalse(unchecked["passed"])
        empty = runner.group_scores(self.GROUPS, results("rule", no_tests=3), {"helper/rule.py"})["core"]
        self.assertIsNone(empty["score"])
        self.assertFalse(empty["passed"], "no scored mutant is not a pass")

    def test_mutants_are_attributed_to_their_module(self):
        self.assertEqual(runner.module_of("cash_validation.x__legacy_entry__mutmut_3"), "cash_validation")
        self.assertEqual(runner.module_of("case_projection.xǁProjectionǁrow__mutmut_1"), "case_projection")
        found = {**results("rule", killed=1), **results("other", survived=1), **results("unrelated", survived=4)}
        report = runner.group_scores(self.GROUPS, found, {"helper/rule.py", "helper/other.py"})
        self.assertEqual(report["core"]["counts"], {"killed": 1})
        self.assertEqual(report["workflow"]["counts"], {"survived": 1})

    def test_a_report_only_group_is_shown_but_never_fails_the_run(self):
        found = {**results("rule", killed=9, survived=1), **results("other", killed=1, survived=9)}
        report = runner.group_scores(self.GROUPS, found, {"helper/rule.py", "helper/other.py"})
        text = runner.markdown(report, "origin/main")
        self.assertIn("| core | 1 | 9 | 1 | 0 | 0 | 0 | 90.0% | 80% | pass |", text)
        self.assertIn("| workflow | 1 | 1 | 9 | 0 | 0 | 0 | 10.0% | 70% | below minimum (report only) |", text)
        self.assertIn("changes since `origin/main`", text)
        self.assertIn("`other.x_rule__mutmut_2`", text)
        report["core"]["passed"] = False
        self.assertIn("**FAIL**", runner.markdown(report, None))


class Staging(unittest.TestCase):
    def repository(self, folder):
        root = Path(folder) / "repo"
        for name in runner.LINKED:
            path = root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            if "." in name:
                path.write_text("{}", encoding="utf-8")
            else:
                path.mkdir(exist_ok=True)
        for name in runner.BUILT:
            (root / name).mkdir(parents=True, exist_ok=True)
        (root / "helper/vendor/python/pkg").mkdir(parents=True)
        (root / "helper/vendor/python/pkg/__init__.py").write_text("", encoding="utf-8")
        (root / "helper/rule.py").write_text("RULE = 1\n", encoding="utf-8")
        (root / "helper/undeployed.py").write_text("", encoding="utf-8")
        manifest = {"deploy": {"rule.py": "helper/rule.py", "vendor/python/pkg/__init__.py": "helper/vendor/python/pkg/__init__.py"}}
        (root / runner.GENERATED / "runtime-manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
        return root

    def test_the_installed_layout_is_mutated_under_its_flat_module_names(self):
        with tempfile.TemporaryDirectory() as folder:
            root = self.repository(folder)
            table = {"mutate_only_covered_lines": True, "groups": {}}
            target = runner.stage(table, ["helper/rule.py"], ["tests/unit/audit_rule.py"], root=root, target=Path(folder) / "stage")
            self.assertEqual((target / "src/rule.py").read_text(encoding="utf-8"), "RULE = 1\n")
            self.assertTrue((target / "src/vendor/python/pkg/__init__.py").is_file())
            self.assertFalse((target / "src/rule.py").is_symlink(), "mutants are written to a copy, never the repository")
            for name in (*runner.LINKED, *runner.BUILT):
                self.assertTrue((target / name).is_symlink(), name)
            self.assertTrue((target / runner.RESULTS).is_dir())
            self.assertFalse((target / runner.RESULTS).is_symlink(), "suites must not write into the repository's results")
            self.assertFalse((root / runner.RESULTS).exists())
            settings = tomllib.loads((target / "pyproject.toml").read_text(encoding="utf-8"))["tool"]["mutmut"]
            self.assertEqual(settings["source_paths"], ["src"])
            self.assertEqual(settings["only_mutate"], ["src/rule.py"])
            self.assertEqual(settings["pytest_add_cli_args_test_selection"], ["tests/unit/audit_rule.py"])
            self.assertNotIn("tests", settings["also_copy"])
            self.assertNotIn("groups", settings)
            self.assertTrue(settings["mutate_only_covered_lines"])

    def test_a_module_the_program_does_not_install_is_refused(self):
        with tempfile.TemporaryDirectory() as folder:
            root = self.repository(folder)
            with self.assertRaisesRegex(ValueError, "not deployed"):
                runner.stage({}, ["helper/undeployed.py"], [], root=root, target=Path(folder) / "stage")

    def test_the_import_path_never_reaches_the_original_helper(self):
        environment = runner.environment(Path("/stage"))
        entries = environment["PYTHONPATH"].split(":")
        self.assertNotIn("/stage/helper", entries)
        self.assertFalse(any(entry.endswith("/helper") for entry in entries))
        self.assertEqual(environment["DW_REPO_ROOT"], "/stage/mutants")
        self.assertEqual(entries[-1], "/stage/src", "child processes import the staged, unmutated copy, last")


class Main(unittest.TestCase):
    def test_changed_modules_tests_and_run_inputs_select_what_is_mutated(self):
        groups = {
            "core": {"files": ["helper/rule.py", "helper/fee.py"], "tests": ["tests/unit/audit_rule.py"]},
            "workflow": {"files": ["helper/other.py"], "tests": ["tests/unit/audit_other.py"]},
        }
        everything = ["helper/rule.py", "helper/fee.py", "helper/other.py"]
        for changed, expected in (
            ({"docs/README.md"}, []),
            ({"helper/fee.py"}, ["helper/fee.py"]),
            ({"tests/unit/audit_rule.py"}, ["helper/rule.py", "helper/fee.py"]),
            ({"tests/unit/audit_other.py", "helper/fee.py"}, ["helper/fee.py", "helper/other.py"]),
            ({"pyproject.toml"}, everything),
            ({"tools/run_mutmut.py"}, everything),
        ):
            with self.subTest(changed=sorted(changed)):
                self.assertEqual(runner.selected_files(groups, changed), expected)

    def test_a_change_outside_the_groups_passes_without_running_mutmut(self):
        with (
            tempfile.TemporaryDirectory() as folder,
            patch.object(runner, "changed_files", return_value={"docs/README.md"}),
            patch.object(runner, "mutmut") as run,
        ):
            summary, report = Path(folder) / "summary.md", Path(folder) / "report.json"
            self.assertEqual(runner.main(["--changed-from", "origin/main", "--summary", str(summary), "--json", str(report)]), 0)
            run.assert_not_called()
            self.assertIn("nothing to mutate", summary.read_text(encoding="utf-8"))
            self.assertEqual(json.loads(report.read_text(encoding="utf-8")), {"passed": True, "groups": {}})

    def test_an_untrustworthy_mutmut_run_reports_no_score(self):
        class Failed:
            returncode, stdout, stderr = 1, "", "failed to collect stats"

        with (
            patch.object(runner, "stage", return_value=Path("/stage")),
            patch.object(runner, "mutmut", return_value=Failed()),
            self.assertRaisesRegex(SystemExit, "trustworthy"),
        ):
            runner.main(["--group", "core"])

    def test_an_unknown_group_is_refused(self):
        with self.assertRaises(SystemExit):
            runner.main(["--group", "unknown"])


if __name__ == "__main__":
    unittest.main()
