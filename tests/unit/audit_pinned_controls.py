"""Security controls, business rules and size limits that program-wide mutation testing found unpinned.

Each check here was already correct; these tests make a regression in any of them fail the gate. They exercise the
owning function directly with synthetic values: no shared folder, network, browser or Windows component is used.
"""

import hashlib
import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import artifact_store
import authoring_validation
import case_shape
import cash_validation
import correction_history
import helper_session
import history_validation
import install_release
import integrity_admin
import integrity_publication
import integrity_verification
import pdf_filing
import render_security
import snow_rules
import ssrs_reports
import store_files
import trusted_connections as trusted

HEX = "0123456789abcdef" * 4


def contained(body):
    return render_security.contained_html("<html><head></head><body>" + body + "</body></html>")


class SecurityControls(unittest.TestCase):
    def test_renderer_refuses_style_attribute_resources_and_refresh(self):
        for body in [
            '<div style="background:url(https://example.invalid/x)">x</div>',
            "<div style=\"background:u\\72l('//example.invalid')\">x</div>",
            '<meta http-equiv="refresh" content="0;url=https://example.invalid/">',
            '<meta http-equiv="REFRESH" content="0">',
        ]:
            with self.subTest(body=body), self.assertRaises(ValueError):
                contained(body)
        for body in [
            '<div style="background:url(data:image/png;base64,AA==)">x</div>',
            '<div style="color:red">x</div>',
            '<meta http-equiv="Content-Type" content="text/html; charset=utf-8">',
        ]:
            with self.subTest(body=body):
                self.assertIn("<body>", contained(body))

    def test_gis_redirects_stay_on_the_original_approved_host(self):
        handler = trusted.Redirects()
        request = trusted.urllib.request.Request("https://maps.cityofmadison.com/x")
        followed = handler.redirect_request(request, io.BytesIO(), 302, "Found", {}, "https://maps.cityofmadison.com/y")
        self.assertEqual(followed.full_url, "https://maps.cityofmadison.com/y")
        # Both hosts are approved, but a redirect may not move to another one.
        with self.assertRaisesRegex(ValueError, "original approved host"):
            handler.redirect_request(request, io.BytesIO(), 302, "Found", {}, "https://opendata.arcgis.com/y")

    def test_install_recovery_refuses_unusable_journal_identities_and_paths(self):
        def journal(identity, name):
            folder = tempfile.TemporaryDirectory()
            self.addCleanup(folder.cleanup)
            local = Path(folder.name)
            (local / "install-transaction.json").write_text(json.dumps({"id": identity, "files": [{"name": name, "existed": False}]}))
            return local

        for identity in ["0" * 31, "0" * 33, "g" * 32, "A" * 32]:
            with self.subTest(identity=identity), self.assertRaisesRegex(ValueError, "recovery identity"):
                install_release.recover(journal(identity, "launch.py"))
        for name in ["/etc/passwd", "../outside.txt", "vendor/../../outside.txt"]:
            with self.subTest(name=name), self.assertRaisesRegex(ValueError, "recovery path"):
                install_release.recover(journal("0" * 32, name))
        local = journal("0" * 32, "added.txt")
        (local / "added.txt").write_text("synthetic")
        (local / "_install-rollback" / ("0" * 32)).mkdir(parents=True)
        self.assertTrue(install_release.recover(local))
        self.assertFalse((local / "added.txt").exists(), "a file the failed install added is removed")

    def test_launch_token_requires_a_full_length_text_token(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, {"LOCALAPPDATA": folder}):
            for token in ["a" * 42, "a" * 44, ""]:
                with self.subTest(length=len(token)):
                    helper_session.prepare(token)
                    with self.assertRaisesRegex(ValueError, "No current helper session"):
                        helper_session.launch_token()
            helper_session.prepare("a" * 43)
            self.assertEqual(helper_session.launch_token(), "a" * 43)

    def test_integrity_baseline_hash_is_empty_or_lowercase_sha256(self):
        self.assertTrue(integrity_publication._baseline_hash(""))
        self.assertTrue(integrity_publication._baseline_hash(HEX))
        for value in [HEX[:-1], HEX + "0", HEX.upper(), "g" * 64, None, 0]:
            with self.subTest(value=value):
                self.assertFalse(integrity_publication._baseline_hash(value))

    def test_a_lock_is_released_when_recovery_starts_while_it_is_being_taken(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            gate = root / ".locks" / (hashlib.sha256(b"lock-recovery").hexdigest() + ".lock")
            real_open = store_files.os.open

            def open_then_recovery_starts(path, *args, **kwargs):
                fd = real_open(path, *args, **kwargs)
                if Path(path) != gate:
                    gate.write_text("{}")
                return fd

            with patch.object(store_files.os, "open", side_effect=open_then_recovery_starts):
                with self.assertRaisesRegex(RuntimeError, "Shared saving is busy"):
                    with store_files.file_lock(root, "case:qa-001", wait=0.2):
                        self.fail("the lock must not be held while recovery runs")
            self.assertEqual(sorted(p.name for p in (root / ".locks").glob("*.lock")), [gate.name], "only the recovery gate remains")
            gate.unlink()
            with store_files.file_lock(root, "case:qa-001", wait=0.2):
                pass


class Policy:
    def __init__(self, allow):
        self.allow = allow

    def policy(self):
        return {"allowZeroBaseDeposits": self.allow}


def item(due, withdrawn=False):
    return {"id": "item_" + due, "due": due, "withdrawn": withdrawn}


class BusinessRules(unittest.TestCase):
    def test_zero_base_deposits_need_city_attorney_approval_from_version_eight(self):
        with self.assertRaisesRegex(ValueError, "City Attorney"):
            cash_validation._validate_zero_base(0, {"authoringVersion": 8}, Policy(False))
        cash_validation._validate_zero_base(0, {"authoringVersion": 7}, Policy(False))
        cash_validation._validate_zero_base(0, {}, Policy(False))
        cash_validation._validate_zero_base(100, {"authoringVersion": 16}, Policy(False))
        cash_validation._validate_zero_base(0, {"authoringVersion": 16}, Policy(True))

    def test_a_corrected_reinspection_notice_keeps_assigned_due_dates(self):
        original = {"type": "reinspectionNotice", "items": [item("2026-09-01"), item("2026-09-15")]}

        def corrected(items, kind="reinspectionNotice"):
            return {"type": kind, "items": items}

        with self.assertRaisesRegex(ValueError, "keeps every due date"):
            correction_history._validate_reinspection_notice_correction(original=original, snap=corrected([item("2026-09-01"), item("2026-10-01")]))
        for label, snap in {
            "unchanged": corrected([item("2026-09-01"), item("2026-09-15")]),
            "withdrawn item": corrected([item("2026-09-01"), dict(item("2026-10-01"), withdrawn=True)]),
            "another type": corrected([item("2026-09-01"), item("2026-10-01")], "notice"),
        }.items():
            with self.subTest(label):
                correction_history._validate_reinspection_notice_correction(original=original, snap=snap)
        other = {"type": "notice", "items": original["items"]}
        correction_history._validate_reinspection_notice_correction(original=other, snap=corrected([item("2026-09-01"), item("2026-10-01")]))

    def test_new_citations_use_the_configured_court_room_and_label(self):
        label = authoring_validation.citation_pricing.policy().get("mc2000CaseNumberLabel", "Building Inspection Case Number")

        def snap(room, case_label, version=9):
            return {"authoringVersion": version, "frozen": {"court": {"room": room, "caseNumberLabel": case_label}}}

        authoring_validation._validate_citation_court(check_date_window=True, snap=snap("RM#203,", label))
        for wrong in [snap("RM#201,", label), snap("RM#203,", "Case"), snap("RM#201,", "Case")]:
            with self.subTest(court=wrong["frozen"]["court"]), self.assertRaisesRegex(ValueError, "court room"):
                authoring_validation._validate_citation_court(check_date_window=True, snap=wrong)
        authoring_validation._validate_citation_court(check_date_window=True, snap=snap("RM#201,", "Case", version=8))
        authoring_validation._validate_citation_court(check_date_window=False, snap=snap("RM#201,", "Case"))

    def test_snow_letters_match_the_current_season_except_in_corrections(self):
        letter = {"season": "synthetic"}
        frozen = {"snowLetter": letter, "body": "<p>synthetic cover</p>"}

        def run(snap, kind="snow.issued"):
            history_validation._validate_history_snow_and_overrides(snap=snap, record={"case": {}}, kind=kind, override_folder=None)

        with (
            patch.object(history_validation, "_validate_snow_record"),
            patch.object(snow_rules, "is_snow", return_value=True),
            patch.object(snow_rules, "read_letter", return_value=letter),
            patch.object(snow_rules, "validate_letter"),
            patch.object(snow_rules, "cover_html", return_value="<p>synthetic cover</p>"),
        ):
            run({"frozen": dict(frozen), "cits": {}})
            with self.assertRaisesRegex(ValueError, "Snow cover wording"):
                run({"frozen": dict(frozen, body="<p>edited</p>"), "cits": {}})
            with self.assertRaisesRegex(ValueError, "Seasonal snow-letter content changed"):
                run({"frozen": dict(frozen, snowLetter={"season": "earlier"}), "cits": {}})
            # A correction keeps the letter it was first issued with.
            run({"frozen": dict(frozen, snowLetter={"season": "earlier"}, body="<p>earlier</p>"), "cits": {}}, kind="correction.issued")

    def test_an_older_anchored_head_is_accepted_only_through_its_recovery_note(self):
        anchored = {"commitHash": "old-commit"}
        chain = {"commits": [{"hash": "new-commit"}]}
        genesis = {"hash": "new-genesis", "administrativeRecovery": {"priorAnchoredCommitHash": "old-commit"}}
        noted = [{"genesisHash": "new-genesis", "administrativeRecovery": True}]
        self.assertFalse(integrity_verification.anchor_mismatch(anchored, chain, genesis, Path("."), noted))
        for label, retained in {
            "entry without recovery": [{"genesisHash": "new-genesis"}],
            "recovery for another history": [{"genesisHash": "other-genesis", "administrativeRecovery": True}],
            "nothing retained": [],
        }.items():
            with self.subTest(label):
                self.assertTrue(integrity_verification.anchor_mismatch(anchored, chain, genesis, Path("."), retained))
        self.assertTrue(integrity_verification.anchor_mismatch(anchored, chain, {"hash": "new-genesis"}, Path("."), noted))
        self.assertFalse(integrity_verification.anchor_mismatch(None, chain, genesis, Path("."), []))

    def test_case_files_carry_inspector_records(self):
        record = {"format": "madison-case-file", "schema": 5, "case": {"id": "c1", "number": "QA-1"}, "events": []}
        case_shape.validate_case(dict(record, inspectors=[{"id": "i1", "name": "SYNTHETIC INSPECTOR"}]))
        case_shape.validate_case(dict(record, inspectors=[]))
        for inspectors in [["i1"], [{"id": "i1"}, None], {"id": "i1"}]:
            with self.subTest(inspectors=inspectors), self.assertRaisesRegex(ValueError, "inspector list"):
                case_shape.validate_case(dict(record, inspectors=inspectors))


class SizeLimits(unittest.TestCase):
    def test_pdf_operation_fields_allow_exactly_120_characters(self):
        operation = {"caseId": "c" * 120, "caseNumber": "QA-1", "docId": "doc_1", "version": HEX}
        artifact_store._checked_operation(operation, "Notice - doc1.pdf")
        with self.assertRaisesRegex(ValueError, "Invalid issued PDF operation"):
            artifact_store._checked_operation(dict(operation, caseId="c" * 121), "Notice - doc1.pdf")

    def test_pdf_names_are_shortened_only_past_170_characters(self):
        self.assertEqual(pdf_filing.safe_name("N" * 170 + ".pdf"), "N" * 170 + ".pdf")
        shortened = pdf_filing.safe_name("N" * 171 + ".pdf")
        self.assertLess(len(shortened), 171)
        self.assertTrue(shortened.endswith(".pdf"))

    def test_artifact_status_takes_at_most_200_items(self):
        with patch.object(pdf_filing, "_artifact_item_status", return_value={"status": "synthetic"}):
            self.assertEqual(len(pdf_filing.artifact_status([{}] * 200)["items"]), 200)
            with self.assertRaisesRegex(ValueError, "Invalid artifact status list"):
                pdf_filing.artifact_status([{}] * 201)

    def test_integrity_recovery_needs_a_two_character_name_and_fifteen_character_reason(self):
        with tempfile.TemporaryDirectory() as folder:
            for administrator, reason in [("A", "R" * 15), ("AB", "R" * 14)]:
                with self.subTest(administrator=administrator, reason=len(reason)), self.assertRaisesRegex(ValueError, "Named administrator"):
                    integrity_admin.recover(folder, "101 TEST - QA-1.json", administrator, reason, confirmed=True)
            # At the limits the request passes the precheck and reaches the (absent) case file.
            with self.assertRaises(FileNotFoundError):
                integrity_admin.recover(folder, "101 TEST - QA-1.json", "AB", "R" * 15, confirmed=True)

    def test_report_exports_may_be_exactly_the_size_limit(self):
        body = b"<Report>" + b" " * (ssrs_reports.MAX_BYTES - len(b"<Report></Report>")) + b"</Report>"
        self.assertEqual(len(body), ssrs_reports.MAX_BYTES)
        self.assertEqual(ssrs_reports._xml_root(body).tag, "Report")
        with self.assertRaisesRegex(ssrs_reports.ReportError, "."):
            ssrs_reports._xml_root(body + b" ")

    def test_gis_answers_may_be_exactly_the_size_limit(self):
        body = b'{"x":"' + b"x" * (trusted.MAX_JSON_BYTES - 8) + b'"}'
        self.assertEqual(len(body), trusted.MAX_JSON_BYTES)

        class Response(io.BytesIO):
            def __init__(self, raw, length):
                super().__init__(raw)
                self.headers = {"Content-Length": str(length)}

            def geturl(self):
                return "https://maps.cityofmadison.com/x"

        with patch.object(trusted.urllib.request.OpenerDirector, "open", return_value=Response(body, len(body))):
            self.assertEqual(len(trusted.fetch_json("https://maps.cityofmadison.com/x")["x"]), trusted.MAX_JSON_BYTES - 8)
        with patch.object(trusted.urllib.request.OpenerDirector, "open", return_value=Response(body, len(body) + 1)):
            with self.assertRaisesRegex(ValueError, "20 MB"):
                trusted.fetch_json("https://maps.cityofmadison.com/x")


if __name__ == "__main__":
    unittest.main()
