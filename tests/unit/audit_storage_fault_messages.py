"""Storage faults found by fault injection report their real cause and leave no silent residue.

A protected receipt torn by a crash names itself instead of reading as tampering; a lock file the share will not let
the program remove is retried and then logged; and hidden temporary files left by interrupted writes are swept once a
day after they are a day old, never from the IT anchor folder.
"""

import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

import case_integrity as integrity
import case_store as store
import integrity_anchors
import store_files
from audit_helper import record

TORN = b'{"digestFile"'


def saved_case(root):
    value = record()
    value["schema"] = 5
    return store.save_case(root, "101 TEST - QA-001.json", value)


class TornReceipt(unittest.TestCase):
    def test_a_torn_receipt_is_named_and_refuses_saves_without_claiming_tampering(self):
        with tempfile.TemporaryDirectory() as folder, tempfile.TemporaryDirectory() as ext:
            root, external = Path(folder), Path(ext)
            saved = saved_case(root)
            integrity.anchor_daily(root, external)
            (external / "2999-01-01-000000000000-x.sha256").write_bytes(TORN)
            result = integrity.verify_record(saved["file"], root, external)
            expected = "Protected receipt 2999-01-01-000000000000-x.sha256 is incomplete or damaged; IT must remove it"
            self.assertFalse(result["valid"])
            self.assertEqual(result["label"], expected)
            self.assertEqual(result["state"], "receipt-damaged")
            self.assertNotIn("changed outside the program", result["label"])
            # Every save still fails closed, and the refusal leads with the real cause.
            with patch.object(integrity, "protected_folder", return_value=external):
                with self.assertRaises(ValueError) as refused:
                    integrity.require_valid(saved["file"], root)
            self.assertTrue(str(refused.exception).startswith(expected), str(refused.exception))
            # Once IT removes the receipt, the case verifies again.
            (external / "2999-01-01-000000000000-x.sha256").unlink()
            self.assertTrue(integrity.verify_record(saved["file"], root, external)["valid"])

    def test_other_damage_keeps_the_tampering_label(self):
        failure = lambda event, expected, actual: {"valid": False, "label": "This record was changed outside the program"}  # noqa: E731
        for error in (ValueError("Protected daily digest changed"), ValueError("Protected receipt x is fine"), KeyError("hash")):
            with self.subTest(error=error):
                self.assertEqual(integrity._damaged_verdict(error, failure)["label"], "This record was changed outside the program")


class LockRelease(unittest.TestCase):
    def lock_files(self, root):
        return sorted(p.name for p in (root / ".locks").glob("*.lock"))

    def test_a_refused_lock_removal_is_retried(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            real, calls = Path.unlink, []

            def flaky(path, *args, **kwargs):
                calls.append(path.name)
                if len(calls) == 1:
                    raise PermissionError(13, "Sharing violation (synthetic)")
                return real(path, *args, **kwargs)

            with patch.object(store_files, "record") as logged:
                with store_files.file_lock(root, "case:101"):
                    pass_through = patch.object(Path, "unlink", flaky)
                    pass_through.start()
                pass_through.stop()
            self.assertEqual(len(calls), 2)
            self.assertEqual(self.lock_files(root), [])
            self.assertIn(("lock", "released"), [c.args[:2] for c in logged.call_args_list])

    def test_a_lock_that_cannot_be_removed_is_logged_as_failed(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            with patch.object(store_files, "record") as logged, patch.object(store_files.time, "sleep"):
                with store_files.file_lock(root, "case:101"):
                    refused = patch.object(Path, "unlink", side_effect=OSError(28, "No space left on device (synthetic)"))
                    refused.start()
                refused.stop()
            statuses = [c.args[:2] for c in logged.call_args_list]
            self.assertIn(("lock", "failed"), statuses)
            self.assertNotIn(("lock", "released"), statuses)
            self.assertEqual(len(self.lock_files(root)), 1, "the lock stays for an administrator to clear")

    def test_another_owners_lock_is_never_removed(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            with store_files.file_lock(root, "case:101"):
                (path,) = (root / ".locks").glob("*.lock")
                path.write_text('{"owner": "someone else"}', encoding="utf-8")
            self.assertTrue(path.exists())

    def test_malformed_lock_metadata_does_not_replace_the_completed_operation_with_a_cleanup_error(self):
        for content in ("[]", "null", "true", "0", '"not a record"', "{"):
            with self.subTest(content=content), tempfile.TemporaryDirectory() as folder:
                root = Path(folder)
                with patch.object(store_files, "record") as logged:
                    with store_files.file_lock(root, "case:101"):
                        (path,) = (root / ".locks").glob("*.lock")
                        path.write_text(content, encoding="utf-8")
                self.assertEqual(path.read_text(encoding="utf-8"), content, "unverifiable ownership never permits deletion")
                self.assertEqual(store_files.held_lock_kinds(), [])
                self.assertIn(("lock", "failed"), [call.args[:2] for call in logged.call_args_list])


class TemporarySweep(unittest.TestCase):
    def setUp(self):
        integrity_anchors._SWEPT.clear()

    def test_day_old_temporaries_are_swept_once_a_day_and_the_anchor_folder_is_untouched(self):
        with tempfile.TemporaryDirectory() as folder, tempfile.TemporaryDirectory() as ext:
            root, external = Path(folder), Path(ext)
            (root / "_integrity").mkdir()
            old = time.time() - integrity_anchors.STALE_TEMPORARY_SECONDS - 60
            stale = [root / "._dw-a.tmp", root / "_integrity" / "._dw-b.tmp", external / "._dw-c.tmp"]
            fresh = root / "._dw-fresh.tmp"
            keep = root / "dw-a.tmp"
            for path in [*stale, fresh, keep]:
                path.write_bytes(b"partial")
                os.utime(path, (old, old))
            os.utime(fresh, None)
            self.assertEqual(integrity_anchors.sweep_stale_temporaries(root), 2)
            self.assertFalse(stale[0].exists())
            self.assertFalse(stale[1].exists())
            self.assertTrue(stale[2].exists(), "the IT anchor folder is never swept")
            self.assertTrue(fresh.exists(), "a write in progress is never swept")
            self.assertTrue(keep.exists(), "only the program's own hidden temporaries are swept")
            # Once per City day per folder.
            again = root / "._dw-d.tmp"
            again.write_bytes(b"partial")
            os.utime(again, (old, old))
            self.assertEqual(integrity_anchors.sweep_stale_temporaries(root), 0)
            self.assertTrue(again.exists())
            integrity_anchors._SWEPT.clear()
            self.assertEqual(integrity_anchors.sweep_stale_temporaries(root), 1)

    def test_anchoring_after_a_save_sweeps_and_a_failed_sweep_never_blocks_it(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            saved_case(root)
            with patch.object(integrity_anchors, "sweep_stale_temporaries") as swept:
                integrity.anchor_after_save(root)
            swept.assert_called_once_with(root)
            with patch.object(integrity_anchors, "sweep_stale_temporaries", side_effect=OSError("share offline")):
                result = integrity.anchor_after_save(root)
            self.assertIn("anchored", result)


if __name__ == "__main__":
    unittest.main(verbosity=2)
