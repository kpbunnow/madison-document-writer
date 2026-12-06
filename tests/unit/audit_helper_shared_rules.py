"""Two helper rules that each had two copies now have one owner (item 4 of the December 5 backlog).

The local-page rule (a loopback Host, no foreign Origin, no cross-site fetch) is applied first by both the read and
the write guard. The lock protocol's blocking rule (the recovery gate blocks every other lock; an administration lock
also blocks case locks) is applied before a lock file is created and again after it is written. Each test drives the
real owner and its real callers with synthetic requests and a temporary folder.
"""

import json
import os
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import server
import store_files

HELPER = Path(server.__file__).resolve().parent


class Request:
    """The handler state the guards read: headers, path and method."""

    def __init__(self, path="/cases/list", command="GET", **headers):
        self.headers = {"Host": f"127.0.0.1:{server.PORT}", "Content-Type": "application/json", **headers}
        self.path = path
        self.command = command

    def _has_token(self):
        return True

    def _has_secret(self, name, expected):
        return False


HEADER_CASES = (
    {},
    {"Host": f"localhost:{server.PORT}"},
    {"Host": f"[::1]:{server.PORT}"},
    {"Host": f"evil.example:{server.PORT}"},
    {"Host": ""},
    {"Origin": f"http://127.0.0.1:{server.PORT}"},
    {"Origin": f"http://localhost:{server.PORT}"},
    {"Origin": "http://127.0.0.1:1"},
    {"Origin": "https://example.com"},
    {"Origin": "null"},
    {"Sec-Fetch-Site": "same-origin"},
    {"Sec-Fetch-Site": "none"},
    {"Sec-Fetch-Site": "same-site"},
    {"Sec-Fetch-Site": "cross-site"},
    {"Host": f"evil.example:{server.PORT}", "Origin": "https://example.com"},
    {"Origin": "https://example.com", "Sec-Fetch-Site": "cross-site"},
)


class LocalPageRule(unittest.TestCase):
    def test_both_guards_answer_exactly_as_the_one_rule(self):
        refused = 0
        for headers in HEADER_CASES:
            with self.subTest(headers=headers):
                request = Request(**headers)
                expected = server.local_page_refusal(request.headers)
                refused += expected is not None
                self.assertEqual(server.Handler._guard_read(request), expected)
                self.assertEqual(server.Handler._guard(request), expected)
        self.assertEqual(refused, 9, "the table exercises every refusal and every allowed form")

    def test_the_rule_reads_the_current_port(self):
        with patch.object(server, "PORT", 9001):
            self.assertIsNone(server.local_page_refusal({"Host": "127.0.0.1:9001", "Origin": "http://127.0.0.1:9001"}))
            self.assertEqual(
                server.local_page_refusal({"Host": "127.0.0.1:9001", "Origin": "http://127.0.0.1:8777"}),
                "the request came from another site",
            )

    def test_each_guard_keeps_its_own_later_checks(self):
        self.assertEqual(server.Handler._guard(Request(**{"Content-Type": "text/plain"})), "expected application/json")
        anonymous = Request()
        anonymous._has_token = lambda: False
        self.assertEqual(server.Handler._guard_read(anonymous), "Forbidden")

    def test_no_second_copy_of_the_rule(self):
        for path in sorted(HELPER.glob("*.py")):
            text = path.read_text(encoding="utf-8")
            with self.subTest(path=path.name):
                expected = 1 if path.name == "server.py" else 0
                self.assertEqual(text.count('Sec-Fetch-Site")'), expected)
                self.assertEqual(text.count("answers only to the local page"), expected)


class LockBlockingRule(unittest.TestCase):
    def setUp(self):
        self.folder = Path(tempfile.mkdtemp(prefix="dw-lock-rule-"))
        self.addCleanup(shutil.rmtree, self.folder, True)
        self.locks = self.folder / ".locks"
        self.locks.mkdir()
        self.gate = self.locks / "gate.lock"
        self.administration = self.locks / "administration.lock"

    def test_truth_table(self):
        rows = []
        for gate in (False, True):
            for administration in (False, True):
                for key in ("lock-recovery", "lock-administration", "case:qa-1", "catalog"):
                    for path, present in ((self.gate, gate), (self.administration, administration)):
                        path.unlink(missing_ok=True)
                        if present:
                            path.write_text("{}", encoding="utf-8")
                    rows.append((gate, administration, key, store_files._lock_blocked(key, self.gate, self.administration)))
        blocked = {(g, a, k) for g, a, k, b in rows if b}
        expected = {(True, a, k) for a in (False, True) for k in ("lock-administration", "case:qa-1", "catalog")} | {
            (g, True, "case:qa-1") for g in (False, True)
        }
        self.assertEqual(blocked, expected)

    def test_a_gate_raised_while_writing_gives_the_new_lock_back(self):
        # The recheck after the owner metadata is written uses the same rule: the gate appears during the write.
        real_write = store_files._write_lock_owner
        gate = self.locks / (store_files.hashlib.sha256(b"lock-recovery").hexdigest() + ".lock")

        def write_then_gate(fd, path, owner):
            real_write(fd, path, owner)
            gate.write_text("{}", encoding="utf-8")

        with patch.object(store_files, "_write_lock_owner", side_effect=write_then_gate), patch.object(store_files.time, "sleep"):
            with self.assertRaisesRegex(RuntimeError, "Shared saving is busy"), store_files.file_lock(self.folder, "case:qa-1", wait=0):
                self.fail("the lock must not be granted")
        self.assertEqual([p.name for p in self.locks.glob("*.lock")], [gate.name], "only the recovery gate remains")

    def test_owned_removal_never_removes_another_owners_lock(self):
        path = self.locks / "case.lock"
        path.write_text(json.dumps({"owner": "someone-else"}), encoding="utf-8")
        store_files._remove_owned(path, "me")
        self.assertTrue(path.exists())
        store_files._remove_owned(path, "me", identity=(-1, -1))
        self.assertTrue(path.exists())
        path.write_text(json.dumps({"owner": "me"}), encoding="utf-8")
        store_files._remove_owned(path, "me")
        self.assertFalse(path.exists())
        path.write_text("partial", encoding="utf-8")
        stat = os.stat(path)
        store_files._remove_owned(path, "me", identity=(stat.st_dev, stat.st_ino))
        self.assertFalse(path.exists(), "a lock whose metadata is incomplete is removed by its file identity")
        store_files._remove_owned(path, "me")  # already gone: no error

    def test_damaged_owner_metadata_is_left_for_recovery_without_a_cleanup_error(self):
        path = self.locks / "damaged.lock"
        for raw in ("[]", "null", "3", '"text"', "{torn", '{"owner":"someone-else"}'):
            with self.subTest(raw=raw):
                path.write_text(raw, encoding="utf-8")
                store_files._remove_owned(path, "me")
                self.assertEqual(path.read_text(encoding="utf-8"), raw)

    def test_a_failed_metadata_write_removes_that_same_file(self):
        with patch.object(store_files.os, "fsync", side_effect=OSError("disk full")):
            with self.assertRaisesRegex(OSError, "disk full"), store_files.file_lock(self.folder, "case:qa-1", wait=0):
                self.fail("the lock must not be granted")
        self.assertEqual(list(self.locks.glob("*.lock")), [])


if __name__ == "__main__":
    unittest.main()
