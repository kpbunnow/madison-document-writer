"""The actual diagnostic completion check must see real nested cooperative locks."""

import tempfile
import unittest
from pathlib import Path

import soak_helper
import store_files


class SoakLocks(unittest.TestCase):
    def test_a_real_nested_lock_blocks_success_until_its_owner_releases_it(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            soak_helper.assert_no_locks(root)
            cases = root / "share" / "Case JSON Files"
            cases.mkdir(parents=True)
            with store_files.file_lock(cases, "case:synthetic-soak"):
                self.assertTrue(list((cases / ".locks").glob("*.lock")))
                with self.assertRaisesRegex(AssertionError, "left a shared lock"):
                    soak_helper.assert_no_locks(root)
            soak_helper.assert_no_locks(root)


if __name__ == "__main__":
    unittest.main()
