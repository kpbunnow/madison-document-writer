"""The mutmut runner's configuration checks, staging, scoring and gate decision, without running mutmut."""

import json
import os
import subprocess
import sys
import tempfile
import time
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

    def test_the_workflow_runs_weekly_and_on_demand_without_a_pull_request_trigger(self):
        workflow = yaml.load((ROOT / ".github/workflows/mutation-testing.yml").read_text(encoding="utf-8"), Loader=yaml.BaseLoader)
        _, groups = runner.configuration()
        self.assertEqual(set(workflow["on"]), {"schedule", "workflow_dispatch"})
        self.assertEqual(workflow["on"]["schedule"], [{"cron": "31 6 * * 1"}])
        inputs = workflow["on"]["workflow_dispatch"]["inputs"]
        self.assertEqual(inputs["group"]["options"], ["all", *groups])
        self.assertEqual(inputs["group"]["default"], "all")
        self.assertEqual(inputs["module"]["default"], "")
        expected = {p for g in groups.values() for p in g["files"]}
        self.assertEqual(set(runner.selected_files(groups, {".github/workflows/mutation-testing.yml"})), expected)
        self.assertEqual(workflow["permissions"], {"contents": "read"})
        jobs = workflow["jobs"]
        commands = {name: "\n".join(step.get("run", "") for step in job["steps"]) for name, job in jobs.items()}
        for name, text in commands.items():
            self.assertNotIn("${{", text, f"{name}: pull request data reaches the shell only through the environment")
        for name, job in jobs.items():
            checkout = next(s for s in job["steps"] if s.get("uses", "").startswith("actions/checkout@"))
            self.assertEqual(checkout["with"]["fetch-depth"], "0", f"{name}: the base commit must be present")
            self.assertEqual(checkout["with"]["persist-credentials"], "false")
        self.assertIn("args=(--list-modules)", commands["select"])
        self.assertIn('args+=(--group "$GROUP")', commands["select"])
        self.assertIn('args+=(--module "$MODULE")', commands["select"])
        self.assertNotIn("--changed-from", commands["select"])
        for job in jobs.values():
            checkout = next(s for s in job["steps"] if s.get("uses", "").startswith("actions/checkout@"))
            self.assertEqual(checkout["with"]["ref"], "${{ github.sha }}")
        self.assertEqual(jobs["mutate"]["strategy"]["matrix"]["module"], "${{ fromJSON(needs.select.outputs.modules) }}")
        self.assertEqual(jobs["mutate"]["strategy"]["fail-fast"], "false", "every module reports, even after one fails")
        self.assertIn('--module "$MODULE"', commands["mutate"])
        budget = float(commands["mutate"].split("--time-budget ", 1)[1].split()[0])
        self.assertLess(budget, float(jobs["mutate"]["timeout-minutes"]), "the budget leaves time to score and upload")
        self.assertIn('--expect "$MODULES"', commands["report"])
        self.assertIn('--summary "$GITHUB_STEP_SUMMARY"', commands["report"])
        self.assertIn("always()", jobs["report"]["if"], "the decision is made even when a module job fails or times out")

    def test_manual_selection_preserves_scope_and_treats_inputs_as_data(self):
        workflow = yaml.load((ROOT / ".github/workflows/mutation-testing.yml").read_text(encoding="utf-8"), Loader=yaml.BaseLoader)
        command = next(s["run"] for s in workflow["jobs"]["select"]["steps"] if s.get("id") == "select")
        _, groups = runner.configuration()
        all_modules = {Path(p).stem for g in groups.values() for p in g["files"]}
        with tempfile.TemporaryDirectory() as folder:
            output, marker = Path(folder) / "output", Path(folder) / "must-not-execute"
            cases = [
                ("all", "", all_modules),
                ("core", "", {Path(p).stem for p in groups["core"]["files"]}),
                ("workflow", "", {Path(p).stem for p in groups["workflow"]["files"]}),
                ("all", "snow_rules", {"snow_rules"}),
                ("core", "projection_rows", None),
                ("all", "$(touch " + str(marker) + ")", None),
            ]
            for group, module, expected in cases:
                with self.subTest(group=group, module=module):
                    output.write_text("", encoding="utf-8")
                    result = subprocess.run(
                        ["bash", "-e", "-c", command],
                        cwd=ROOT,
                        env={**os.environ, "GROUP": group, "MODULE": module, "GITHUB_OUTPUT": str(output)},
                        capture_output=True,
                        encoding="utf-8",
                        check=False,
                    )
                    self.assertEqual(result.returncode == 0, expected is not None, result.stdout + result.stderr)
                    if expected is not None:
                        selected = json.loads(output.read_text(encoding="utf-8").split("modules=", 1)[1])
                        self.assertEqual(set(selected), expected)
                    self.assertFalse(marker.exists(), "manual input must never execute as shell syntax")

    def test_floors_record_modules_below_the_minimum_only(self):
        _, groups = runner.configuration()
        core = groups["core"]
        self.assertTrue(core["floors"], "the core modules measured below 80% are recorded")
        for module, floor in core["floors"].items():
            self.assertIn(f"helper/{module}.py", core["files"])
            self.assertLess(floor, core["minimum"])
        self.assertEqual(runner.required_score(core, "pricing_amounts"), 80)

    def test_bad_groups_are_refused(self):
        group = '[tool.mutmut.groups.core]\nminimum = {minimum}\nfiles = {files}\ntests = ["tests/audit_rule.py"]\n{extra}'
        cases = {
            "no groups": ("[tool.mutmut]\n", "at least one group"),
            "minimum above 100": (group.format(minimum=101, files='["helper/rule.py"]', extra=""), "percentage"),
            "zero minimum": (group.format(minimum=0, files='["helper/rule.py"]', extra=""), "percentage"),
            "missing file": (group.format(minimum=80, files='["helper/missing.py"]', extra=""), "existing repository file"),
            "not a helper module": (group.format(minimum=80, files='["tests/audit_rule.py"]', extra=""), "helper modules"),
            "text blocking flag": (group.format(minimum=80, files='["helper/rule.py"]', extra='blocking = "no"\n'), "true or false"),
            "a floor at the minimum": (group.format(minimum=80, files='["helper/rule.py"]', extra="floors = { rule = 80 }\n"), "below the minimum"),
            "a floor for another module": (
                group.format(minimum=80, files='["helper/rule.py"]', extra="floors = { other = 50 }\n"),
                "does not mutate",
            ),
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
        "core": {"minimum": 80, "files": ["helper/rule.py", "helper/fee.py"], "tests": [], "floors": {"fee": 65.2}},
        "workflow": {"minimum": 70, "blocking": False, "files": ["helper/other.py"], "tests": []},
    }

    def score(self, found, *files):
        return runner.module_scores(self.GROUPS, found, set(files))

    def test_the_score_counts_detected_over_scored_and_leaves_uncovered_lines_out(self):
        report = self.score(results("rule", killed=7, segfault=1, survived=1, timeout=1, no_tests=5), "helper/rule.py")
        self.assertEqual(list(report), ["rule"], "a module that was not run is not reported")
        rule = report["rule"]
        self.assertEqual((rule["scored"], rule["score"], rule["required"]), (10, 80.0, 80))
        self.assertTrue(rule["passed"], "exactly the minimum passes")
        self.assertEqual(len(rule["notKilled"]), 7)

    def test_below_the_minimum_or_an_incomplete_run_fails(self):
        below = self.score(results("rule", killed=79, survived=21), "helper/rule.py")["rule"]
        self.assertEqual(below["score"], 79.0)
        self.assertFalse(below["passed"])
        unchecked = self.score(results("rule", killed=10, not_checked=1), "helper/rule.py")["rule"]
        self.assertEqual(unchecked["unexpectedStatuses"], ["not checked"])
        self.assertFalse(unchecked["passed"])
        for found in (results("rule", no_tests=3), {}):
            empty = self.score(found, "helper/rule.py")["rule"]
            self.assertIsNone(empty["score"])
            self.assertFalse(empty["passed"], "no scored mutant is not a pass")

    def test_a_recorded_floor_blocks_a_drop_but_not_the_measured_score(self):
        at_floor = self.score(results("fee", killed=652, survived=348), "helper/fee.py")["fee"]
        self.assertEqual((at_floor["score"], at_floor["required"]), (65.2, 65.2))
        self.assertTrue(at_floor["passed"])
        dropped = self.score(results("fee", killed=651, survived=349), "helper/fee.py")["fee"]
        self.assertFalse(dropped["passed"])
        self.assertFalse(runner.verdict({"fee": dropped}))
        text = runner.markdown({"fee": dropped}, None)
        self.assertIn("| `fee` | core | 651 | 349 | 0 | 0 | 0 | 65.1% | 65.2% (recorded floor) | **FAIL** |", text)

    def test_mutants_are_attributed_to_their_module(self):
        self.assertEqual(runner.module_of("cash_validation.x__legacy_entry__mutmut_3"), "cash_validation")
        self.assertEqual(runner.module_of("case_projection.xǁProjectionǁrow__mutmut_1"), "case_projection")
        found = {**results("rule", killed=1), **results("other", survived=1), **results("unrelated", survived=4)}
        report = self.score(found, "helper/rule.py", "helper/other.py")
        self.assertEqual(report["rule"]["counts"], {"killed": 1})
        self.assertEqual(report["other"]["counts"], {"survived": 1})
        self.assertNotIn("unrelated", report)

    def test_a_report_only_group_is_shown_but_never_fails_the_run(self):
        found = {**results("rule", killed=9, survived=1), **results("other", killed=1, survived=9)}
        report = self.score(found, "helper/rule.py", "helper/other.py")
        self.assertTrue(runner.verdict(report))
        text = runner.markdown(report, "origin/main")
        self.assertIn("| `rule` | core | 9 | 1 | 0 | 0 | 0 | 90.0% | 80% | pass |", text)
        self.assertIn("| `other` | workflow | 1 | 9 | 0 | 0 | 0 | 10.0% | 70% | below minimum (report only) |", text)
        self.assertIn("- core: 9 of 10 scored mutants killed (90.0%).", text)
        self.assertIn("changes since `origin/main`", text)
        self.assertIn("`other.x_rule__mutmut_2`", text)
        report["rule"]["passed"] = False
        self.assertIn("**FAIL**", runner.markdown(report, None))
        self.assertFalse(runner.verdict(report))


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
            self.assertEqual(json.loads(report.read_text(encoding="utf-8")), {"passed": True, "base": "origin/main", "modules": {}})

    def test_an_untrustworthy_mutmut_run_reports_no_score(self):
        class Failed:
            returncode, stdout, stderr = 1, "", "failed to collect stats"

        with (
            patch.object(runner, "stage", return_value=Path("/stage")),
            patch.object(runner, "mutmut", return_value=Failed()),
            self.assertRaisesRegex(SystemExit, "trustworthy"),
        ):
            runner.main(["--group", "core"])

    def test_the_selection_is_listed_for_one_job_per_module(self):
        with patch.object(runner, "changed_files", return_value={"helper/pricing_amounts.py", "docs/README.md"}), patch("builtins.print") as shown:
            self.assertEqual(runner.main(["--list-modules", "--changed-from", "origin/main"]), 0)
        self.assertEqual(json.loads(shown.call_args.args[0]), ["pricing_amounts"])
        with patch("builtins.print") as shown:
            runner.main(["--list-modules", "--module", "snow_rules"])
        self.assertEqual(json.loads(shown.call_args.args[0]), ["snow_rules"])
        with self.assertRaises(SystemExit):
            runner.main(["--list-modules", "--module", "server"])

    def test_module_reports_are_combined_and_a_missing_one_fails(self):
        scored = Scoring.GROUPS
        with tempfile.TemporaryDirectory() as folder, patch.object(runner, "configuration", return_value=({}, scored)):
            reports = Path(folder) / "reports"
            reports.mkdir()
            for module, found in (("rule", results("rule", killed=9, survived=1)), ("other", results("other", survived=1))):
                report = runner.module_scores(scored, found, {f"helper/{module}.py"})
                (reports / f"{module}.json").write_text(
                    json.dumps(runner.evidence.envelope(report, "abc123", runner.verdict(report), runner.evidence.context(ROOT))), encoding="utf-8"
                )
            summary = Path(folder) / "summary.md"
            arguments = ["--combine", str(reports), "--changed-from", "abc123", "--summary", str(summary)]
            with patch("builtins.print"):
                self.assertEqual(runner.main([*arguments, "--expect", '["rule", "other"]']), 0)
            text = summary.read_text(encoding="utf-8")
            self.assertIn("changes since `abc123`", text)
            self.assertIn("| `rule` | core |", text)
            self.assertIn("| `other` | workflow |", text)
            with self.assertRaisesRegex(SystemExit, "no trustworthy mutation result for: fee"):
                runner.main([*arguments, "--expect", '["rule", "fee"]'])
            (reports / "rule.json").write_text(
                json.dumps(
                    runner.evidence.envelope(
                        runner.module_scores(scored, results("rule", killed=1, survived=9), {"helper/rule.py"}),
                        "abc123",
                        False,
                        runner.evidence.context(ROOT),
                    )
                ),
                encoding="utf-8",
            )
            with patch("builtins.print"):
                self.assertEqual(runner.main([*arguments, "--expect", '["rule"]']), 1)
            with patch("builtins.print"):
                self.assertEqual(runner.main(["--combine", str(reports), "--expect", "[]", "--summary", str(summary)]), 0)
            self.assertIn("nothing to mutate", summary.read_text(encoding="utf-8"))

    def test_a_spent_time_budget_scores_the_tested_mutants_and_leaves_the_module_incomplete(self):
        tested = results("pricing_amounts", killed=9, survived=1, not_checked=5)
        with (
            tempfile.TemporaryDirectory() as folder,
            patch.object(runner, "stage", return_value=Path("/stage")),
            patch.object(runner, "mutmut", return_value=None) as run,
            patch.object(runner, "statuses", return_value=tested),
            patch("builtins.print"),
        ):
            report = Path(folder) / "report.json"
            self.assertEqual(runner.main(["--module", "pricing_amounts", "--time-budget", "2", "--json", str(report)]), 1)
            self.assertEqual(run.call_args.kwargs["budget"], 120)
            module = json.loads(report.read_text(encoding="utf-8"))["modules"]["pricing_amounts"]
        self.assertEqual((module["score"], module["unexpectedStatuses"], module["passed"]), (90.0, ["not checked"], False))
        self.assertEqual(runner.result_label(module), "**INCOMPLETE**")
        self.assertIn(
            "`pricing_amounts`: incomplete run, not checked (5); the score covers only the mutants tested.",
            runner.markdown({"pricing_amounts": module}, None),
        )
        self.assertEqual(runner.result_label({**module, "blocking": False}), "incomplete (report only)")
        with (
            patch.object(runner, "stage", return_value=Path("/stage")),
            patch.object(runner, "mutmut", return_value=None),
            patch.object(runner, "statuses", return_value=results("pricing_amounts", not_checked=3)),
            self.assertRaisesRegex(SystemExit, "before any mutant was tested"),
        ):
            runner.main(["--module", "pricing_amounts", "--time-budget", "1"])

    @unittest.skipUnless(os.name == "posix", "mutmut workers require POSIX; Linux CI exercises process-group termination")
    def test_the_budget_stops_mutmut_and_its_workers(self):
        original = runner.subprocess.Popen
        # A parent that starts a worker of its own, as mutmut does, and outlives the budget.
        slow = "import subprocess, sys, time; subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)']); time.sleep(60)"

        def stand_in(command, **options):
            return original([sys.executable, "-c", slow], **options)

        with (
            tempfile.TemporaryDirectory() as folder,
            patch.object(runner, "environment", return_value=dict(os.environ)),
            patch.object(runner.subprocess, "Popen", side_effect=stand_in),
        ):
            started = time.monotonic()
            self.assertIsNone(runner.mutmut(Path(folder), "run", budget=1))
            self.assertLess(time.monotonic() - started, 20, "the worker holding the output pipes was stopped too")

    def test_an_unknown_group_is_refused(self):
        with self.assertRaises(SystemExit):
            runner.main(["--group", "unknown"])


if __name__ == "__main__":
    unittest.main()
