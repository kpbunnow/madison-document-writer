"""The isolated recovery drill (tools/recovery_drill.py) runs whole on synthetic records, checks every supported
restore form, stays inside its own disposable folder and leaves the helper's module settings as it found them."""

import json
from pathlib import Path
import tempfile
import unittest

import case_integrity
import recovery_drill
import server

EXPECTED = [
    "whole-folder-restore-is-byte-identical",
    "every-restored-case-verifies-against-the-IT-anchor",
    "case-event-and-frozen-version-identities-unchanged",
    "PDF-original-and-receipt-match:101 TEST LANE - notice - notice1.pdf",
    "PDF-original-and-receipt-match:101 TEST LANE - citation - citation.pdf",
    "PDF-filing-retry-replays-the-receipt-without-rendering",
    "held-save-exact-retry-is-already-committed-without-duplicate",
    "earlier-backup-is-refused-as-changed-outside-the-program",
    "recoverable-window-is-the-work-after-the-backup",
    "missing-shared-receipt-with-a-device-receipt-needs-administrator-review",
    "earlier-backup-with-a-rolled-back-anchor-folder-verifies-as-current",
    "a-changed-restored-case-is-named-not-accepted",
    "a-changed-PDF-original-is-never-overwritten",
    "downloaded-case-record-verifies-on-its-own",
    "helper-recovery-copy-reads-back-exactly",
    "a-changed-recovery-copy-is-refused",
]


class RecoveryDrill(unittest.TestCase):
    def test_every_form_restores_and_every_refusal_is_named(self):
        before = (server.HERE, server.BACKUP_ROOT, server.make_pdf, case_integrity.SETTINGS)
        with tempfile.TemporaryDirectory() as work:
            out = Path(work) / "record" / "drill.json"
            self.assertEqual(recovery_drill.main(["--out", str(out), "--cases", "3"]), 0)
            report = json.loads(out.read_text(encoding="utf-8"))
        self.assertEqual((server.HERE, server.BACKUP_ROOT, server.make_pdf, case_integrity.SETTINGS), before, "helper settings restored")
        self.assertTrue(report["passed"])
        self.assertEqual(report["format"], "madison-recovery-drill")
        self.assertEqual([c["scenario"] for c in report["checks"]], EXPECTED)
        self.assertTrue(all(c["passed"] for c in report["checks"]))
        self.assertEqual(
            report["recoverableWindow"]["measured"],
            {
                "eventsAfterEarlierBackup": ["drill_after_backup"],
                "pdfOriginalsAfterEarlierBackup": ["101 TEST LANE - citation - citation.pdf"],
            },
        )
        self.assertEqual(report["recoverableWindow"]["deviceSaveDelayMs"], 1500)
        self.assertEqual(report["recoverableWindow"]["recoveryCopyDelayMs"], 700)
        self.assertIn("restore-copy-current", report["timingsMs"])
        self.assertNotIn(tempfile.gettempdir() + "/dw-recovery-drill-", json.dumps(report), "the record names no private drill path")

    def test_the_delays_it_reports_are_the_programs(self):
        root = Path(recovery_drill.ROOT)
        self.assertIn("}, %d);" % recovery_drill.DEVICE_SAVE_DELAY_MS, (root / "app/modules/draft_save_controls.js").read_text(encoding="utf-8"))
        self.assertIn("}, %d);" % recovery_drill.RECOVERY_COPY_DELAY_MS, (root / "app/modules/automatic_recovery.js").read_text(encoding="utf-8"))

    def test_a_path_outside_the_disposable_folder_stops_the_drill(self):
        with tempfile.TemporaryDirectory() as work:
            drill = recovery_drill.Drill(work, 1)
            drill.inside(Path(work) / "share")
            for outside in (Path(work).parent, Path(work + "-sibling"), Path(recovery_drill.ROOT)):
                with self.assertRaisesRegex(RuntimeError, "outside its disposable folder"):
                    drill.inside(outside)

    def test_a_failed_check_fails_the_run(self):
        with tempfile.TemporaryDirectory() as work:
            drill = recovery_drill.Drill(work, 1)
            with self.assertRaisesRegex(AssertionError, "synthetic"):
                drill.check("synthetic", False)
            self.assertEqual(drill.checks, [{"scenario": "synthetic", "passed": False}])


if __name__ == "__main__":
    unittest.main()
