"""Source-bound assurance evidence rejects drift, stale or incomplete success claims."""

import copy
import contextlib
import io
import json
from pathlib import Path
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import audit_sbom as sbom_fixtures
import recovery_drill
from release_evidence import fingerprint, source_provenance
import sbom


class InventoryEvidence(unittest.TestCase):
    def test_changed_values_missing_platforms_and_duplicate_references_are_refused(self):
        original = sbom.document()
        self.assertEqual(sbom.problems(original), [])
        for change in ("version", "hash", "duplicate", "runtime", "metadata", "serial"):
            with self.subTest(change=change):
                bom = copy.deepcopy(original)
                if change == "version":
                    bom["components"][0]["version"] = "0.0.0-INACCURATE"
                elif change == "hash":
                    bom["components"][0]["hashes"][0]["content"] = "0" * 128
                elif change == "duplicate":
                    bom["components"].append(copy.deepcopy(bom["components"][0]))
                elif change == "runtime":
                    bom["components"] = [c for c in bom["components"] if c["bom-ref"] != "runtime:chromium"]
                elif change == "metadata":
                    bom["metadata"]["component"]["version"] = "stale"
                else:
                    bom["serialNumber"] = "urn:uuid:00000000-0000-0000-0000-000000000000"
                self.assertTrue(sbom.problems(bom), "inaccurate inventory must not pass: " + change)

    def test_a_lock_package_without_a_valid_registry_digest_is_not_inventory_evidence(self):
        for integrity in (None, "sha512-invalid", "sha512-YQ=="):
            with self.subTest(integrity=integrity), tempfile.TemporaryDirectory() as folder:
                entry = {"version": "1.0.0", "dev": True}
                if integrity is not None:
                    entry["integrity"] = integrity
                (Path(folder) / "package-lock.json").write_text(json.dumps({"packages": {"node_modules/example": entry}}), encoding="utf-8")
                with self.assertRaises(ValueError):
                    sbom.npm_components(Path(folder))

    def test_all_supported_import_syntax_is_inventory_evidence(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "app/modules").mkdir(parents=True)
            (root / "app/assets").mkdir()
            probe = root / "app/modules/probe.js"
            forms = [
                "import value from 'unlisted-package';",
                "/* label */ import value from 'unlisted-package';",
                "export const load = () => import(`unlisted-package`);",
                "const prefix = 1; import value from 'unlisted-package';",
                "export { value } from 'unlisted-package';",
                "const value = require('unlisted-package');",
            ]
            for source in forms:
                with self.subTest(source=source):
                    probe.write_text(source, encoding="utf-8")
                    self.assertEqual(sbom.browser_package_imports(root), ["unlisted-package"])
            probe.write_text('const text = `import("not-an-import")`; // import("also-not-import")\n', encoding="utf-8")
            self.assertEqual(sbom.browser_package_imports(root), [])
            probe.write_text("export const load = (name) => import(name);", encoding="utf-8")
            inventory = sbom.browser_import_inventory(root)
            self.assertEqual(inventory["packages"], [])
            self.assertTrue(inventory["unresolved"], "unresolved dynamic references cannot be silently treated as inventoried")
            probe.unlink()
            (root / "app/assets/shared.js").write_text('import "asset-package";', encoding="utf-8")
            self.assertEqual(sbom.browser_package_imports(root), ["asset-package"])

    def test_unresolved_import_fails_the_public_inventory_check(self):
        fixture = sbom_fixtures.Gaps("test_the_copy_starts_clean")
        fixture.setUp()
        self.addCleanup(fixture.doCleanups)
        (fixture.root / "app/modules/probe.js").write_text("export const load = (name) => import(name);", encoding="utf-8")
        self.assertEqual(
            fixture.problems(),
            ["browser module has an unresolved import: app/modules/probe.js: dynamic import"],
        )


BROWSER_SCENARIOS = [
    "committed-draft-notes-import-walk-and-held-save-survive-browser-termination",
    "uncommitted-IndexedDB-write-rolls-back-after-browser-termination",
    "browser-and-helper-restart-retains-work-until-explicit-clear-confirmation",
    "actual-IndexedDB-abort-preserves-prior-bytes-and-retry-commits",
    "failed-required-read-blocks-editing-and-restart-restores-original-work",
    "held-save-reconnects-to-real-helper-without-duplicate-issuance",
    "downloaded-workspace-backup-restores-and-survives-subsequent-crash",
]


class BrowserEvidence(unittest.TestCase):
    def invoke(self, folder, mutate=None, produce=True):
        real_run = subprocess.run

        def child(command, **kwargs):
            if command[0] != "node":
                return real_run(command, **kwargs)
            if produce:
                root = recovery_drill.ROOT
                source = source_provenance(root, fingerprint(root))
                report = {
                    "format": "madison-browser-recovery",
                    "version": 1,
                    "browserVersion": "159.0.8154.6",
                    "mode": "portable-not-Windows-evidence",
                    "passed": True,
                    "sourceCommit": source["sourceCommit"],
                    "sourceClean": source["sourceClean"],
                    "sourceInputsSha256": source["verifiedInputsSha256"],
                    "drillRun": kwargs["env"]["DW_RECOVERY_DRILL_RUN"],
                    "runtimeHashes": {
                        name: recovery_drill.sha((root / "build/dist" / name).read_bytes())
                        for name in ("madison-document-writer.html", "madison-reports.html")
                    },
                    "checks": [{"scenario": name, "passed": True} for name in BROWSER_SCENARIOS],
                }
                if mutate:
                    mutate(report)
                target = Path(kwargs["env"]["DW_WINDOWS_OUTPUT"])
                (target / "browser.json").write_text(json.dumps(report), encoding="utf-8")
            return SimpleNamespace(returncode=0, stderr="")

        with patch.object(recovery_drill.subprocess, "run", side_effect=child):
            return recovery_drill.browser_drill(Path(folder) / "drill.json")

    def test_complete_fresh_results_pass_and_zero_exit_without_a_new_result_fails(self):
        with tempfile.TemporaryDirectory() as folder:
            self.assertTrue(self.invoke(folder)["passed"])
            self.assertFalse(self.invoke(folder, produce=False)["passed"], "a prior passed report cannot stand in for new work")

    def test_an_interrupted_drill_invalidates_the_previous_passed_result(self):
        with tempfile.TemporaryDirectory() as folder:
            out = Path(folder) / "drill.json"
            out.write_text('{"passed":true,"status":"completed"}', encoding="utf-8")
            with patch.object(recovery_drill.Drill, "run", side_effect=KeyboardInterrupt()):
                with self.assertRaises(KeyboardInterrupt):
                    recovery_drill.main(["--out", str(out), "--cases", "1"])
            report = json.loads(out.read_text(encoding="utf-8"))
            self.assertFalse(report["passed"])
            self.assertEqual(report["status"], "running")

    def test_output_cannot_overwrite_source_or_invalidate_its_own_source_receipt(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            protected = root / "version.json"
            protected.write_text('{"identity":"synthetic-source"}', encoding="utf-8")
            with patch.object(recovery_drill, "ROOT", root), contextlib.redirect_stderr(io.StringIO()):
                with self.assertRaises(SystemExit):
                    recovery_drill.main(["--out", str(protected), "--cases", "1"])
            self.assertEqual(protected.read_text(encoding="utf-8"), '{"identity":"synthetic-source"}')

    def test_wrong_source_runtime_run_mode_or_scenario_set_is_refused(self):
        mutations = {
            "run": lambda r: r.update(drillRun="old-run"),
            "source": lambda r: r.update(sourceCommit="wrong-source"),
            "inputs": lambda r: r.update(sourceInputsSha256="0" * 64),
            "runtime": lambda r: r["runtimeHashes"].update({"madison-document-writer.html": "0" * 64}),
            "mode": lambda r: r.update(mode="native-windows"),
            "format": lambda r: r.update(format="other"),
            "version": lambda r: r.update(version=2),
            "browser": lambda r: r.update(browserVersion=""),
            "missing": lambda r: r["checks"].pop(),
            "duplicate": lambda r: r["checks"].__setitem__(0, r["checks"][1]),
            "failed": lambda r: r["checks"][0].update(passed=False),
        }
        for name, mutate in mutations.items():
            with self.subTest(name=name), tempfile.TemporaryDirectory() as folder:
                self.assertFalse(self.invoke(folder, mutate)["passed"])


if __name__ == "__main__":
    unittest.main()
