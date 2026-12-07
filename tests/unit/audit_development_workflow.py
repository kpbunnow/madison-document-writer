"""PR metadata must not execute title text; CI stays read-only and verifies the reviewed head."""

import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

import yaml
from release_evidence import source_provenance

ROOT = Path(__file__).resolve().parents[2]


class DevelopmentWorkflow(unittest.TestCase):
    def test_every_project_python_job_uses_the_314_toolchain(self):
        for name in ("verify.yml", "pr-format.yml", "windows-recovery.yml"):
            for job in self.workflow(name)["jobs"].values():
                pins = [s["with"]["python-version"] for s in job["steps"] if "setup-python@" in s.get("uses", "")]
                self.assertEqual(len(pins), 1, name)
                for pin in pins:
                    if "matrix.python" in pin:
                        self.assertEqual(job["strategy"]["matrix"]["python"], ["3.14.10"])
                    else:
                        self.assertEqual(pin, "3.14.10", name)

    def test_every_node_job_uses_one_exact_patched_release(self):
        # Exact patch pins only; a range or "lts/*" would change the toolchain without review.
        pins = [
            step["with"]["node-version"]
            for path in (ROOT / ".github/workflows").glob("*.yml")
            for job in self.workflow(path.name)["jobs"].values()
            for step in job["steps"]
            if "setup-node@" in step.get("uses", "")
        ]
        self.assertTrue(pins)
        self.assertEqual(set(pins), {"24.22.3"})

    def test_tooling_installs_bootstrap_the_hash_pinned_pip_first(self):
        lock = (ROOT / "requirements-bootstrap.txt").read_text(encoding="utf-8")
        requirements = [line for line in lock.splitlines() if line and not line.startswith((" ", "#"))]
        self.assertEqual(requirements, ["pip==26.3 \\"], "the bootstrap installs pip alone, never standalone vendored libraries")
        self.assertEqual(len(re.findall(r"--hash=sha256:[0-9a-f]{64}", lock)), 2)
        for path in (ROOT / ".github/workflows").glob("*.yml"):
            for name, job in self.workflow(path.name)["jobs"].items():
                commands = "\n".join(step.get("run", "") for step in job["steps"])
                if "-r requirements-dev.txt" not in commands:
                    continue
                bootstrap = commands.find("--require-hashes -r requirements-bootstrap.txt")
                self.assertGreaterEqual(bootstrap, 0, f"{path.name}/{name}")
                self.assertLess(bootstrap, commands.find("-r requirements-dev.txt"), f"{path.name}/{name}")
                self.assertIn("assert pip.__version__ == '26.3'", commands, f"{path.name}/{name}")

    def test_offline_parser_install_runs_on_the_bundled_city_pip(self):
        steps = self.workflow("windows-recovery.yml")["jobs"]["windows-recovery"]["steps"]
        offline = next(s for s in steps if s.get("name") == "Verify bundled CPython 3.14 parser installs offline")["run"]
        self.assertIn('python -m venv "$env:RUNNER_TEMP\\city-python"', offline)
        self.assertIn("'@ | & $cityPython -", offline)
        self.assertNotIn("requirements-bootstrap.txt", offline)

    def test_windows_recovery_always_reports_one_result(self):
        # A required check must report on every pull request; a skipped matrix job never reports its expanded name.
        import windows_recovery_scope as scope

        workflow = self.workflow("windows-recovery.yml")
        self.assertEqual(workflow["on"]["pull_request"], "", "pull requests are never filtered out by path")
        self.assertEqual(tuple(workflow["on"]["push"]["paths"]), scope.PATHS)
        jobs = workflow["jobs"]
        self.assertEqual(jobs["scope"]["permissions"], {"contents": "read", "pull-requests": "read"})
        self.assertIn("python -I tools/windows_recovery_scope.py", jobs["scope"]["steps"][-1]["run"])
        self.assertEqual(jobs["windows-recovery"]["needs"], "scope")
        self.assertEqual(jobs["windows-recovery"]["if"], "needs.scope.outputs.run == 'true'")
        result = jobs["result"]
        self.assertEqual(result["name"], "Windows recovery")
        self.assertNotIn("strategy", result)
        self.assertEqual(result["needs"], ["scope", "windows-recovery"])
        self.assertEqual(result["if"], "always()")
        guard = result["steps"][-1]
        outcomes = ["success", "failure", "cancelled", "skipped", ""]
        for scope_result in outcomes:
            for run in ["true", "false", ""]:
                for windows in outcomes:
                    with self.subTest(scope=scope_result, run=run, windows=windows):
                        completed = subprocess.run(
                            ["bash", "-c", guard["run"]],
                            env={**os.environ, "SCOPE_RESULT": scope_result, "RUN": run, "WINDOWS_RESULT": windows},
                            capture_output=True,
                            encoding="utf-8",
                        )
                        passed = scope_result == "success" and (run, windows) in {("true", "success"), ("false", "skipped")}
                        self.assertEqual(completed.returncode == 0, passed)

    def test_windows_recovery_scope_runs_unless_a_pull_request_touches_nothing_relevant(self):
        import windows_recovery_scope as scope

        self.assertFalse(scope.decide("pull_request", ["docs/developer/THREAT-MODEL.md", "tests/unit/audit_sbom.py"]))
        self.assertFalse(scope.decide("pull_request", []))
        self.assertFalse(scope.decide("pull_request", ["apps/x.js", "helperx/y.py", "tools.md"]), "prefixes match folders only")
        for name in ["helper/server.py", "app/modules/a.js", "tests/windows/x.cjs", "tools/build.py", "version.json"]:
            self.assertTrue(scope.decide("pull_request", ["README.md", name]), name)
        self.assertTrue(scope.decide("pull_request", ["docs/a.md"] * scope.LISTING_LIMIT), "a possibly truncated list runs")
        for event in ["push", "workflow_dispatch"]:
            self.assertTrue(scope.decide(event, []), event)
        with tempfile.TemporaryDirectory() as folder:
            listing = Path(folder) / "changed.txt"
            # The workflow lists a renamed file's earlier name too, so moving a file out of helper/ still runs.
            listing.write_text("docs/moved.py\nhelper/moved.py\n", encoding="utf-8")
            for event, expected in [("pull_request", "run=true"), ("push", "run=true")]:
                completed = subprocess.run(
                    [sys.executable, "-I", str(ROOT / "tools/windows_recovery_scope.py"), event, str(listing)],
                    capture_output=True,
                    encoding="utf-8",
                    check=True,
                )
                self.assertEqual(completed.stdout.strip(), expected)
            listing.write_text("docs/only.md\n", encoding="utf-8")
            completed = subprocess.run(
                [sys.executable, "-I", str(ROOT / "tools/windows_recovery_scope.py"), "pull_request", str(listing)],
                capture_output=True,
                encoding="utf-8",
                check=True,
            )
            self.assertEqual(completed.stdout.strip(), "run=false")
            missing = subprocess.run(
                [sys.executable, "-I", str(ROOT / "tools/windows_recovery_scope.py"), "pull_request", str(Path(folder) / "absent.txt")],
                capture_output=True,
                encoding="utf-8",
            )
            self.assertNotEqual(missing.returncode, 0, "an unreadable list fails rather than skipping Windows")

    def test_every_action_is_pinned_to_a_full_sha_with_its_exact_release(self):
        lines = [line for path in sorted((ROOT / ".github/workflows").glob("*.yml")) for line in path.read_text(encoding="utf-8").splitlines()]
        uses = [line.split("uses:", 1)[1].strip() for line in lines if re.match(r"^\s*(?:- )?uses:", line)]
        self.assertTrue(uses)
        for use in uses:
            self.assertRegex(use, r"^actions/[a-z-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$")
        # The cache action's major upgrade is reviewed separately; its tag and commit must agree.
        self.assertIn("actions/cache@55cc8345863c7cc4c66a329aec7e433d2d1c52a9 # v6.1.0", uses)

    def workflow(self, name):
        # GitHub uses YAML's event key "on"; BaseLoader avoids YAML 1.1's boolean coercion of that key.
        return yaml.load((ROOT / ".github/workflows" / name).read_text(encoding="utf-8"), Loader=yaml.BaseLoader)

    def test_job_environment_expressions_use_available_contexts(self):
        # GitHub validates job-level env before runner context exists. Step env has different rules.
        allowed = {"github", "inputs", "matrix", "needs", "secrets", "strategy", "vars"}
        for path in (ROOT / ".github/workflows").glob("*.yml"):
            for name, job in self.workflow(path.name)["jobs"].items():
                for value in job.get("env", {}).values():
                    for context in re.findall(r"\$\{\{\s*(\w+)\.", value):
                        self.assertIn(context, allowed, f"{path.name}/{name}: unavailable job env context {context}")

    def test_ci_is_readonly_and_pins_actions_and_toolchain(self):
        workflow = self.workflow("verify.yml")
        self.assertIn("pull_request", workflow["on"])
        self.assertNotIn("pull_request_target", workflow["on"])
        self.assertEqual(workflow["permissions"], {"contents": "read"})
        steps = workflow["jobs"]["full-gate"]["steps"]
        for step in steps:
            if "uses" in step:
                self.assertRegex(step["uses"], r"^actions/[a-z-]+@[0-9a-f]{40}$")
        checkout = next(s for s in steps if s.get("uses", "").startswith("actions/checkout@"))
        self.assertIn("pull_request.head.sha", checkout["with"]["ref"])
        self.assertEqual(checkout["with"]["persist-credentials"], "false")
        commands = "\n".join(s.get("run", "") for s in steps)
        self.assertIn("npm ci", commands)
        self.assertIn("--require-hashes", commands)
        self.assertIn("python tools/verify_release.py", commands)
        self.assertNotIn("DW_FAST=1", commands)
        self.assertEqual(next(s for s in steps if "upload-artifact@" in s.get("uses", ""))["if"], "always()")

    def test_advisory_workflow_is_read_only_and_gives_its_alert_token_to_one_step(self):
        workflow = self.workflow("dependency-advisories.yml")
        self.assertNotIn("pull_request", workflow["on"])
        self.assertNotIn("pull_request_target", workflow["on"])
        self.assertEqual(workflow["permissions"], {"contents": "read"})
        job = workflow["jobs"]["advisories"]
        self.assertNotIn("permissions", job)
        secret_steps = [step for step in job["steps"] if "secrets." in str(step)]
        self.assertEqual([step["name"] for step in secret_steps], ["Check Python manifests, vendored Leaflet and runtime patch levels"])
        self.assertEqual(secret_steps[0]["env"], {"GITHUB_TOKEN": "${{ secrets.DEPENDABOT_ALERTS_TOKEN || github.token }}"})
        self.assertNotIn("env", job)

    def test_pr_title_is_data_and_missing_sections_fail(self):
        workflow = self.workflow("pr-format.yml")
        self.assertNotIn("pull_request_target", workflow["on"])
        command = next(s["run"] for s in workflow["jobs"]["pr-format"]["steps"] if "run" in s)
        self.assertNotIn("${{", command, "untrusted titles must be passed as environment data, never shell interpolation")
        script = command.split("python3 - <<'PY'\n", 1)[1].rsplit("\nPY", 1)[0]
        body = (ROOT / ".github/pull_request_template.md").read_text(encoding="utf-8")
        for title, text, expected in [
            ("fix(storage): preserve drafts during startup", body, 0),
            ("release: 2026-10-24 R63", body, 0),
            ("release: 2026-99-99 R63", body, 1),
            ("Miscellaneous changes", body, 1),
            ("docs(development): update review guidance", "No sections", 1),
        ]:
            with self.subTest(title=title):
                run = subprocess.run(
                    [sys.executable, "-c", script], env={**os.environ, "PR_TITLE": title, "PR_BODY": text}, capture_output=True, encoding="utf-8"
                )
                self.assertEqual(run.returncode, expected, run.stdout + run.stderr)
        with tempfile.TemporaryDirectory() as folder:
            marker = Path(folder) / "must-not-execute"
            title = "fix(storage): $(touch " + str(marker) + ")"
            run = subprocess.run(
                [sys.executable, "-c", script], env={**os.environ, "PR_TITLE": title, "PR_BODY": body}, capture_output=True, encoding="utf-8"
            )
            self.assertEqual(run.returncode, 0, run.stderr)
            self.assertFalse(marker.exists())

    def test_browser_cache_is_exact_and_never_skips_installation_or_verification(self):
        workflow = self.workflow("verify.yml")
        browser_path = workflow["jobs"]["stages"]["env"]["PLAYWRIGHT_BROWSERS_PATH"]
        self.assertNotRegex(browser_path, r"(?:^|/)\.{1,2}(?:/|$)", "actions/cache refuses dot or parent path components")
        self.assertEqual(browser_path, workflow["jobs"]["full-gate"]["env"]["PLAYWRIGHT_BROWSERS_PATH"])
        steps = workflow["jobs"]["stages"]["steps"]
        cache = next(s for s in steps if s.get("uses", "").startswith("actions/cache@"))
        for part in ("runner.os", "runner.arch", "steps.playwright.outputs.version", "hashFiles('package-lock.json')"):
            self.assertIn(part, cache["with"]["key"])
        self.assertNotIn("restore-keys", cache["with"], "no fallback to another browser or dependency lock")
        install = next(s for s in steps if "npx playwright install --with-deps chromium" in s.get("run", ""))
        gate = next(s for s in steps if "python tools/verify_release.py" in s.get("run", ""))
        self.assertNotIn("if", install, "a cache hit never skips OS dependency/browser installation checks")
        self.assertNotIn("if", gate, "cached binaries are not cached passing results")

    def test_full_gate_cannot_succeed_after_a_failed_cancelled_or_skipped_stage(self):
        workflow = self.workflow("verify.yml")
        workers = workflow["jobs"]["stages"]
        self.assertEqual(workers["strategy"]["matrix"]["stage"], ["regression", "browser"])
        self.assertEqual(workers["strategy"]["fail-fast"], "false")
        gate = workflow["jobs"]["full-gate"]
        self.assertEqual(gate["needs"], "stages")
        self.assertEqual(gate["if"], "always()")
        guard = gate["steps"][0]
        self.assertEqual(guard["env"]["STAGE_RESULT"], "${{ needs.stages.result }}")
        for status in ["success", "failure", "cancelled", "skipped", ""]:
            with self.subTest(status=status):
                result = subprocess.run(
                    ["bash", "-c", guard["run"]], env={**os.environ, "STAGE_RESULT": status}, capture_output=True, encoding="utf-8"
                )
                self.assertEqual(result.returncode == 0, status == "success")
        self.assertEqual(gate["permissions"], {"contents": "read", "actions": "read"})
        self.assertFalse(any("download-artifact@" in step.get("uses", "") for step in gate["steps"]))
        assembly = next(step for step in gate["steps"] if "--assemble-github" in step.get("run", ""))
        self.assertEqual(assembly["env"], {"GITHUB_TOKEN": "${{ github.token }}"})
        for job in workflow["jobs"].values():
            self.assertNotIn("continue-on-error", job)
            for step in job["steps"]:
                if "continue-on-error" in step:
                    self.assertTrue(step.get("uses", "").startswith("actions/upload-artifact@"))
                    self.assertEqual(step["continue-on-error"], "true")
                    self.assertRegex(step["id"], r"^upload_[1-9]+_[12]$")
                if "uses" in step:
                    self.assertRegex(step["uses"], r"^actions/[a-z-]+@[0-9a-f]{40}$")

    def test_upload_retries_are_bounded_same_payload_and_final_failure_is_fatal(self):
        for name in ("verify.yml", "windows-recovery.yml"):
            for job in self.workflow(name)["jobs"].values():
                uploads = [step for step in job["steps"] if step.get("uses", "").startswith("actions/upload-artifact@")]
                self.assertEqual(len(uploads) % 3, 0)
                for offset in range(0, len(uploads), 3):
                    first, second, third = uploads[offset : offset + 3]
                    prefix = first["id"].removesuffix("_1")
                    self.assertEqual([step["id"] for step in [first, second, third]], [prefix + "_1", prefix + "_2", prefix + "_3"])
                    self.assertEqual(first["continue-on-error"], "true")
                    self.assertEqual(second["continue-on-error"], "true")
                    self.assertNotIn("continue-on-error", third, "all upload attempts failing must fail the job")
                    self.assertEqual(second["if"], "${{ !cancelled() && steps." + prefix + "_1.outcome == 'failure' }}")
                    self.assertEqual(
                        third["if"],
                        "${{ !cancelled() && steps." + prefix + "_1.outcome == 'failure' && steps." + prefix + "_2.outcome == 'failure' }}",
                    )
                    for retry in [second, third]:
                        self.assertEqual(retry["uses"], first["uses"])
                        self.assertEqual(retry["with"], {**first["with"], "overwrite": "true"})
                    if first["with"]["name"].startswith("stage-"):
                        self.assertEqual(first["if"], "success()")
                        self.assertEqual(first["with"]["if-no-files-found"], "error")

    def test_source_archive_without_git_keeps_content_provenance(self):
        with tempfile.TemporaryDirectory() as folder:
            first = source_provenance(Path(folder), {"file": "hash-a"})
            second = source_provenance(Path(folder), {"file": "hash-b"})
            self.assertIsNone(first["sourceCommit"])
            self.assertIsNone(first["sourceClean"])
            self.assertRegex(first["verifiedInputsSha256"], r"^[a-f0-9]{64}$")
            self.assertNotEqual(first["verifiedInputsSha256"], second["verifiedInputsSha256"])

    @unittest.skipUnless(shutil.which("git"), "Git is optional for extracted source ZIPs")
    def test_git_provenance_distinguishes_clean_commit_and_changed_source(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)

            def git(*args):
                return subprocess.run(["git", *args], cwd=root, check=True, capture_output=True, encoding="utf-8")

            git("init")
            (root / "source.txt").write_text("original", encoding="utf-8")
            git("add", "source.txt")
            git("-c", "user.name=Synthetic Review", "-c", "user.email=synthetic@example.invalid", "commit", "-m", "Synthetic checkpoint")
            clean = source_provenance(root, {"source.txt": "first"})
            self.assertTrue(clean["sourceClean"])
            self.assertEqual(clean["sourceCommit"], git("rev-parse", "HEAD").stdout.strip())
            (root / "source.txt").write_text("changed", encoding="utf-8")
            self.assertFalse(source_provenance(root, {"source.txt": "second"})["sourceClean"])


if __name__ == "__main__":
    unittest.main()
