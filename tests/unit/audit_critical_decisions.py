"""Critical decisions that the December 5 risk-weighted coverage review found unexecuted or unpinned.

Each test drives the real owner (the helper's HTTP handler, the session file, the launcher's readiness check, the
shared lock, administrator recovery, PDF filing and draft backups) with synthetic inputs and checks the refusal and
its effect: what was refused, that nothing secret was returned and that nothing on disk changed.
"""

import copy
import hashlib
import hmac
import http.server
import json
import os
import shutil
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest.mock import patch

import case_integrity as integrity
import case_store as store
import citation_pricing
import desktop_launch
import draft_backups
import helper_session
import integrity_admin
import pdf_filing
import server
import store_files
from audit_citation_pricing_rules import policy_snapshots
from audit_helper import record
from audit_r28_helper import pair
from audit_workflow import followup, initial

ROOT = Path(os.environ.get("DW_REPO_ROOT") or Path(__file__).resolve().parents[2])


class Helper(unittest.TestCase):
    """A real helper on an ephemeral port serving the test build."""

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        for name in ["madison-document-writer.html", "madison-reports.html"]:
            shutil.copyfile(ROOT / "build/dist" / name, self.root / name)
        patches = [patch.object(server, "HERE", self.root), patch.object(server, "SESSION_BOOTSTRAP", "B" * 43)]
        for item in patches:
            item.start()
            self.addCleanup(item.stop)
        self.http = server.Server(("127.0.0.1", 0), server.Handler)
        self.port = server.PORT
        server.PORT = self.http.server_address[1]
        self.base = f"http://127.0.0.1:{server.PORT}"
        self.thread = threading.Thread(target=self.http.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.http.shutdown()
        self.http.server_close()
        self.thread.join()
        server.PORT = self.port
        self.temp.cleanup()

    def post(self, route, body, headers):
        request = urllib.request.Request(self.base + route, data=body, method="POST", headers={"Content-Type": "application/json", **headers})
        try:
            with urllib.request.urlopen(request) as response:
                return response.status, response.read()
        except urllib.error.HTTPError as error:
            return error.code, error.read()

    def get(self, route, headers):
        try:
            with urllib.request.urlopen(urllib.request.Request(self.base + route, headers=headers)) as response:
                return response.status, response.read()
        except urllib.error.HTTPError as error:
            return error.code, error.read()


class Authorization(Helper):
    def test_a_token_must_match_exactly(self):
        token = server.SESSION_TOKEN
        for wrong in ("", token[:-1], token[:10], token + "x", "é" * 43):
            with self.subTest(wrong=wrong[:12]):
                status, body = self.get("/locks/status", {"X-DocWriter-Token": wrong})
                self.assertEqual(status, 403)
                self.assertNotIn(token.encode(), body)
        # The exact token passes authorization (the route then needs a configured case folder).
        self.assertNotEqual(self.get("/locks/status", {"X-DocWriter-Token": token})[0], 403)

    def test_the_bootstrap_secret_releases_the_session_only_for_an_empty_json_object(self):
        secret = {"X-DocWriter-Bootstrap": "B" * 43}
        for refused in ({"X-DocWriter-Bootstrap": "B" * 42}, {"X-DocWriter-Bootstrap": ""}, {}):
            with self.subTest(headers=refused):
                status, body = self.post("/session/bootstrap", b"{}", refused)
                self.assertEqual(status, 403)
                self.assertNotIn(server.SESSION_TOKEN.encode(), body)
        for body in (b'{"x":1}', b"[]", b"null", b'{"padding": "more than sixteen bytes"}'):
            with self.subTest(body=body):
                status, answer = self.post("/session/bootstrap", body, secret)
                self.assertEqual(status, 400)
                self.assertNotIn(server.SESSION_TOKEN.encode(), answer)
        status, answer = self.post("/session/bootstrap", b"{}", secret)
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(answer)["token"], server.SESSION_TOKEN)

    def test_administration_routes_refuse_before_reading_the_case_folder(self):
        token = {"X-DocWriter-Token": server.SESSION_TOKEN}
        for route in ("/administration/deposit-override", "/administration/snow-letter"):
            with self.subTest(route=route), patch.object(server, "case_dir", side_effect=AssertionError("not reached")):
                self.assertEqual(self.post(route, b"{}", {})[0], 403)
                status, body = self.post(route, b"[]", token)
                self.assertEqual(status, 400)
                self.assertIn(b"Expected JSON object", body)

    def test_the_write_guard_refuses_foreign_context_on_its_own(self):
        """do_POST checks Host, Origin and fetch site first; _guard repeats them for every write route so a change
        to the read guard alone cannot open a write route."""

        class Request:
            def __init__(self, **headers):
                self.headers = {"Host": f"127.0.0.1:{server.PORT}", "Content-Type": "application/json", **headers}

        guard = server.Handler._guard
        self.assertIsNone(guard(Request()))
        self.assertIsNone(guard(Request(Origin=f"http://localhost:{server.PORT}", **{"Sec-Fetch-Site": "same-origin"})))
        for headers in (
            {"Host": f"evil.example:{server.PORT}"},
            {"Origin": "https://example.com"},
            {"Origin": "http://127.0.0.1:1"},
            {"Sec-Fetch-Site": "cross-site"},
            {"Sec-Fetch-Site": "same-site"},
            {"Content-Type": "text/plain"},
            {"Content-Type": "application/x-www-form-urlencoded"},
        ):
            with self.subTest(headers=headers):
                self.assertIsNotNone(guard(Request(**headers)))

    def test_a_write_with_the_session_token_still_needs_a_json_body(self):
        token = {"X-DocWriter-Token": server.SESSION_TOKEN}
        for ctype in ("text/plain", "application/x-www-form-urlencoded", "multipart/form-data"):
            with self.subTest(ctype=ctype), patch.object(server, "case_dir", side_effect=AssertionError("not reached")):
                status, body = self.post("/locks/release", b"{}", {**token, "Content-Type": ctype})
                self.assertEqual(status, 403)
                self.assertIn(b"expected application/json", body)


class HelperProof(unittest.TestCase):
    def test_the_status_proof_is_bound_to_its_own_purpose(self):
        """A known answer computed independently: HMAC-SHA256 over a purpose prefix and the challenge, so a value the
        helper signs for any other purpose can never pass as proof of identity."""
        token, challenge = "t" * 43, "c" * 43
        expected = hmac.new(token.encode(), b"dw-status:" + challenge.encode(), hashlib.sha256).hexdigest()
        self.assertEqual(helper_session.status_proof(token, challenge), expected)
        self.assertNotEqual(helper_session.status_proof(token, challenge), hmac.new(token.encode(), challenge.encode(), hashlib.sha256).hexdigest())
        self.assertNotEqual(helper_session.status_proof("u" * 43, challenge), expected)


class SessionFile(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.folder = Path(self.temp.name) / "profile"
        self.folder.mkdir()

    @unittest.skipIf(os.name == "nt", "POSIX symlink and mode semantics")
    def test_a_linked_or_shared_session_file_is_refused(self):
        real = Path(self.temp.name) / "elsewhere.json"
        real.write_text(json.dumps({"token": "t" * 43, "bootstrap": "b" * 43}), encoding="utf-8")
        os.chmod(real, 0o600)
        link = self.folder / helper_session.NAME
        link.symlink_to(real)
        with self.assertRaisesRegex(ValueError, "unsafe"):
            helper_session.check_private(link)
        with self.assertRaisesRegex(ValueError, "unsafe"):
            helper_session.prepare("t" * 43, self.folder)
        self.assertEqual(json.loads(real.read_text(encoding="utf-8"))["bootstrap"], "b" * 43, "the linked file is not rewritten")
        link.unlink()
        shared = self.folder / helper_session.NAME
        shared.write_text(json.dumps({"token": "t" * 43, "bootstrap": "b" * 43}), encoding="utf-8")
        os.chmod(shared, 0o644)
        with self.assertRaisesRegex(ValueError, "readable only by this user"):
            helper_session.prepare("t" * 43, self.folder)

    @unittest.skipIf(os.name == "nt", "POSIX mode semantics")
    def test_a_damaged_master_is_never_replaced_silently(self):
        path = self.folder / helper_session.NAME
        for master in ("short", 7, None):
            with self.subTest(master=master):
                path.write_text(json.dumps({"token": "t" * 43, "bootstrap": master}), encoding="utf-8")
                os.chmod(path, 0o600)
                before = path.read_bytes()
                with self.assertRaisesRegex(ValueError, "session file is invalid"):
                    helper_session.prepare("n" * 43, self.folder)
                self.assertEqual(path.read_bytes(), before)
        path.write_text(json.dumps({"token": "t" * 43, "bootstrap": "m" * 43}), encoding="utf-8")
        os.chmod(path, 0o600)
        # A valid file is accepted, but each launch issues a new bootstrap secret (THREAT-MODEL.md: abandoned origin).
        master = helper_session.prepare("n" * 43, self.folder)
        self.assertNotEqual(master, "m" * 43, "an earlier launch's master never survives a new session")
        self.assertEqual(json.loads(path.read_text(encoding="utf-8")), {"token": "n" * 43, "bootstrap": master})


class LauncherReadiness(unittest.TestCase):
    def answering(self, status, body):
        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                raw = json.dumps(body).encode()
                self.send_response(status)
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def log_message(self, *args):
                pass

        httpd = http.server.HTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()

        def stop():
            httpd.shutdown()
            httpd.server_close()
            thread.join()

        self.addCleanup(stop)
        return httpd.server_address[1]

    def test_a_program_that_is_not_a_helper_is_neither_versioned_nor_confirmed(self):
        for status, body in ((500, {"ok": True, "version": "x"}), (200, ["not", "a", "record"]), (200, "text")):
            with self.subTest(status=status, body=body):
                port = self.answering(status, body)
                with patch.object(desktop_launch, "PORT", port), patch.object(helper_session, "launch_token", return_value="t" * 43):
                    with self.assertRaisesRegex(ValueError, "Not a Document Writer readiness answer"):
                        desktop_launch.local_status(timeout=2)
                    self.assertIsNone(desktop_launch.helper_version(timeout=2))
                    self.assertFalse(desktop_launch.confirmed_helper(timeout=2))


class SharedLocks(unittest.TestCase):
    def test_a_lock_removed_by_an_administrator_during_the_operation_still_releases_cleanly(self):
        with tempfile.TemporaryDirectory() as folder:
            with patch.object(store_files, "record") as logged, store_files.file_lock(Path(folder), "case:101"):
                for path in (Path(folder) / ".locks").glob("*.lock"):
                    path.unlink()
            self.assertIn(("lock", "released"), [c.args[:2] for c in logged.call_args_list])
            self.assertNotIn(("lock", "failed"), [c.args[:2] for c in logged.call_args_list])


class Recovery(unittest.TestCase):
    def test_administrator_recovery_refuses_a_valid_record_and_writes_nothing(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            value = record()
            value["schema"] = 5
            name = "101 TEST - QA-001.json"
            store.save_case(root, name, value)
            before = {p.relative_to(root): p.read_bytes() for p in root.rglob("*") if p.is_file() and ".locks" not in p.parts}
            with self.assertRaisesRegex(ValueError, "recovery is unnecessary"):
                integrity_admin.recover(root, name, "Admin Example", "Reviewed the record with IT in detail", confirmed=True)
            after = {p.relative_to(root): p.read_bytes() for p in root.rglob("*") if p.is_file() and ".locks" not in p.parts}
            self.assertEqual(before, after)
            self.assertFalse((root / "_integrity" / "quarantine").exists())
            self.assertTrue(integrity.verify_record(json.loads((root / name).read_bytes()), root)["valid"])

    def test_draft_backup_locations_take_only_plain_identities(self):
        with patch.object(server, "BACKUP_ROOT", Path("/nonexistent-backups")):
            w, c = "a" * 32, "b" * 32
            self.assertEqual(draft_backups.backup_location(w, c), Path("/nonexistent-backups") / w / c)
            for workspace, case in (("../" + w[3:], c), (w, "../" + c[3:]), (w, c[:31]), (w, c + "0"), (w, c.upper()), (w, ""), (w, 5), (None, c)):
                with self.subTest(workspace=workspace, case=case), self.assertRaises(ValueError):
                    draft_backups.backup_location(workspace, case)


class PdfOriginals(unittest.TestCase):
    def test_a_pdf_written_by_another_program_during_filing_is_never_replaced(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "Notice - 101 - abcd1234.pdf"
            mine, theirs = b"%PDF-1.7 mine", b"%PDF-1.7 theirs"

            def raced(path, body):
                Path(path).write_bytes(theirs)
                raise FileExistsError(path)

            with patch.object(server, "publish_new", side_effect=raced), self.assertRaisesRegex(ValueError, "already exists with different contents"):
                pdf_filing.file_pdf_bytes(target, mine)
            self.assertEqual(target.read_bytes(), theirs)
            target.unlink()

            def same(path, body):
                Path(path).write_bytes(body)
                raise FileExistsError(path)

            with patch.object(server, "publish_new", side_effect=same):
                self.assertEqual(pdf_filing.file_pdf_bytes(target, mine), str(target))
            self.assertEqual(target.read_bytes(), mine)

    def test_a_verified_copy_needs_a_plain_document_identity(self):
        checksum = "0" * 64
        for doc_id in ("", "a", "../etc", "x" * 101, None, "ok id"):
            with self.subTest(doc_id=doc_id), self.assertRaisesRegex(ValueError, "Invalid document identity"):
                pdf_filing.verified_artifact("Notice - 101 - abcd1234.pdf", checksum, doc_id)


class Publication(unittest.TestCase):
    """Refusals that keep issued documents consistent, through the real shared save."""

    NAME = "101 TEST LANE - QA-LIFE.json"

    def refused(self, value, message):
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaisesRegex(ValueError, message):
                store.save_case(Path(folder), self.NAME, value)
            self.assertFalse((Path(folder) / self.NAME).exists(), "nothing is written for a refused document")

    def test_items_need_distinct_identities_and_numbers(self):
        for field, value in (("id", "item_2"), ("no", "2")):
            with self.subTest(distinct=field):
                notice = initial()
                items = notice["events"][0]["payload"]["snapshot"]["items"]
                items.append(dict(copy.deepcopy(items[0]), **{field: value}))
                self.refused(notice, "unique item identities and numbers")
        notice = initial()
        items = notice["events"][0]["payload"]["snapshot"]["items"]
        items.append(dict(copy.deepcopy(items[0]), id="item_2", no="2"))
        with tempfile.TemporaryDirectory() as folder:
            self.assertTrue(store.save_case(Path(folder), self.NAME, notice)["ok"])

    def test_a_new_citation_selects_only_outstanding_items(self):
        self.refused(followup(initial(), "c", "citation", outcome="corrected"), "Only outstanding items may be selected")
        with tempfile.TemporaryDirectory() as folder:
            self.assertTrue(store.save_case(Path(folder), self.NAME, followup(initial(), "c", "citation"))["ok"])

    def test_a_compliance_letter_cannot_close_unresolved_items(self):
        self.refused(followup(initial(), "d", "compliance"), "cannot close unresolved items")
        corrected = followup(initial(), "a", "extension", outcome="corrected")
        with tempfile.TemporaryDirectory() as folder:
            self.assertTrue(store.save_case(Path(folder), self.NAME, followup(corrected, "b", "compliance"))["ok"])

    def test_only_the_notice_named_by_an_issuance_group_can_carry_its_citation(self):
        """A later citation claiming an initial issuance group it does not belong to is refused for that reason."""
        for change in ({"citationId": "second_citation"}, {"id": "other_group"}):
            with self.subTest(change=change):
                value = pair()
                event = copy.deepcopy(value["events"][-1])
                snap = event["payload"]["snapshot"]
                event.update(id="second_citation_event", at="2026-08-01T15:00:00.002Z")
                event["payload"].update(docId="second_citation", expectedHead=["issued_1", "initial_citation_event"])
                snap.update(id="second_citation", issuanceGroup=dict(snap["issuanceGroup"], **change))
                snap["items"][0]["id"] = "second_item"
                snap["cits"] = {"second_item": dict(snap["cits"]["charged_item"], num="QA-INITIAL-2")}
                value["events"].append(event)
                self.refused(value, "must be saved with its reviewed Official Notice")


class MandatoryAppearance(unittest.TestCase):
    """A mandatory-appearance charge is a legal hold: the defendant must appear, so no deposit may be stated."""

    def charges(self):
        found = [s for s in policy_snapshots() if next(iter(s["cits"].values())).get("mandatoryAppearance")]
        self.assertTrue(found, "the current schedule has mandatory-appearance charges")
        for snap in found:
            snap["mailed"] = snap["inspDate"]
            snap["frozen"]["court"] = {
                "room": "RM#203,",
                "caseNumberLabel": citation_pricing.policy().get("mc2000CaseNumberLabel", "Building Inspection Case Number"),
            }
            next(iter(snap["cits"].values()))["policyVersionHash"] = citation_pricing.policy()["versionHash"]
            yield snap

    def test_pricing_and_authoring_both_refuse_a_deposit(self):
        for snap in self.charges():
            charge = next(iter(snap["cits"].values()))
            at = snap["inspDate"] + "T15:00:00Z"
            self.assertIsNone(citation_pricing.validate_pricing(snap, []))
            store.validate_authoring(snap, at=at, check_date_window=False, original=None)
            for amount in ("50.00", "0"):
                with self.subTest(ord=charge["ord"], amount=amount):
                    held = copy.deepcopy(snap)
                    next(iter(held["cits"].values()))["amount"] = amount
                    with self.assertRaisesRegex(ValueError, "Mandatory appearance permits no deposit"):
                        citation_pricing.validate_pricing(held, [])
                    with self.assertRaisesRegex(ValueError, "Mandatory appearance permits no deposit"):
                        store.validate_authoring(held, at=at, check_date_window=False, original=None)


class MutationCatalog(unittest.TestCase):
    """The mutation pilot's catalog must still describe the code: a mutant whose text moved is reported invalid, not
    killed, so drift silently removes a check."""

    def test_every_mutant_applies_exactly_once_and_names_existing_suites(self):
        catalog = json.loads((ROOT / "tools/mutation-pilot.json").read_text(encoding="utf-8"))
        ids = [m["id"] for m in catalog["mutants"]]
        self.assertEqual(len(ids), len(set(ids)))
        for mutant in catalog["mutants"]:
            with self.subTest(id=mutant["id"]):
                self.assertEqual((ROOT / mutant["file"]).read_text(encoding="utf-8").count(mutant["find"]), 1)
                self.assertNotEqual(mutant["find"], mutant["replace"])
                self.assertTrue(mutant["suites"])
                for suite in mutant["suites"]:
                    self.assertTrue((ROOT / "tests/unit" / suite).is_file(), suite)


class PendingTransaction(unittest.TestCase):
    """A first registration interrupted after its durable intent: the intent is completed only exactly as planned."""

    NAME = "101 TEST - QA-001.json"

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.value = record()
        self.value["schema"] = 4
        store.save_case(self.root, self.NAME, self.value)
        self.value["schema"] = 5
        real = store.atomic_write

        def interrupted(path, raw):
            if Path(path) == self.root / self.NAME:
                raise OSError("synthetic interruption before the case write")
            return real(path, raw)

        with patch.object(store, "atomic_write", side_effect=interrupted), self.assertRaises(OSError):
            store.save_case(self.root, self.NAME, self.value)
        (self.intent,) = (self.root / "_integrity" / "transactions").glob("*.json")
        self.planned = json.loads(self.intent.read_bytes())

    def refused(self, message):
        case = (self.root / self.NAME).read_bytes()
        with self.assertRaisesRegex(ValueError, message):
            store.save_case(self.root, self.NAME, self.value)
        self.assertEqual((self.root / self.NAME).read_bytes(), case)
        self.assertTrue(self.intent.exists(), "the intent is kept for an administrator")

    def test_a_changed_intent_or_case_is_never_completed(self):
        changes = (
            ("previousRevision", "XYZ", "baseline is invalid"),
            ("fileName", "101 TEST - QA-002.json", "identity changed"),
            ("recordHash", "0" * 64, "is damaged"),
        )
        for key, value, message in changes:
            with self.subTest(key=key):
                self.intent.write_text(json.dumps({**self.planned, key: value}), encoding="utf-8")
                self.refused(message)
        self.intent.write_text(json.dumps(self.planned), encoding="utf-8")
        original = (self.root / self.NAME).read_bytes()
        outside = json.loads(original)
        outside["case"]["owner"] = "CHANGED OUTSIDE THE PROGRAM"
        (self.root / self.NAME).write_text(json.dumps(outside), encoding="utf-8")
        self.refused("Case changed during a pending integrity transaction")
        (self.root / self.NAME).write_bytes(original)
        with self.assertRaisesRegex(ValueError, "Complete the pending integrity transaction"):
            integrity.publish_record(self.root, self.root / self.NAME, self.planned["record"], original)
        saved = store.save_case(self.root, self.NAME, self.value)
        self.assertTrue(saved["ok"])
        self.assertEqual(list((self.root / "_integrity" / "transactions").glob("*.json")), [])
        self.assertTrue(integrity.verify_record(json.loads((self.root / self.NAME).read_bytes()), self.root)["valid"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
