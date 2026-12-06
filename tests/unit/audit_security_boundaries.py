"""Adversarial real-HTTP/file checks for the current threat model. Isolated synthetic data only."""

import hashlib
import http.client
import json
import unittest
from unittest.mock import patch
from urllib.parse import quote

import helper_logging
import helper_session
import server
from audit_critical_decisions import Helper


class ProtocolBoundaries(Helper):
    def request(self, method, route, body=None, headers=None):
        connection = http.client.HTTPConnection("127.0.0.1", server.PORT, timeout=5)
        try:
            connection.request(method, route, body=body, headers=headers or {})
            response = connection.getresponse()
            return response.status, response.read()
        finally:
            connection.close()

    def get(self, route, headers):
        return self.request("GET", route, headers=headers)

    def post(self, route, body, headers):
        return self.request("POST", route, body, {"Content-Type": "application/json", **headers})

    def test_foreign_context_cannot_read_or_write_even_with_a_valid_token(self):
        for context in (
            {"Host": "foreign.invalid:8777"},
            {"Host": "127.0.0.1.evil.invalid:8777"},
            {"Origin": "null"},
            {"Origin": "https://localhost:8777"},
            {"Origin": "http://localhost:1"},
            {"Sec-Fetch-Site": "cross-site"},
            {"Sec-Fetch-Site": "same-site"},
        ):
            headers = {"X-DocWriter-Token": server.SESSION_TOKEN, **context}
            with self.subTest(context=context), patch.object(server, "case_dir", side_effect=AssertionError("must refuse before shared I/O")):
                for code, answer in (self.get("/cases/list", headers), self.post("/draft-backups/write", b"{}", headers)):
                    self.assertEqual(code, 403)
                    self.assertNotIn(server.SESSION_TOKEN.encode(), answer)

    def test_invalid_sizes_and_non_object_json_never_reach_the_backup_writer(self):
        route = "/draft-backups/write"
        headers = {"X-DocWriter-Token": server.SESSION_TOKEN, "Content-Type": "application/json"}
        fail = lambda data: self.fail("invalid request reached the writer")
        with patch.dict(server.SHARED_ROUTES, {route: fail}):
            for size, expected in (("-1", 413), ("0", 413), (str(server.MAX_BODY + 1), 413), ("invalid", 400)):
                with self.subTest(size=size):
                    connection = http.client.HTTPConnection("127.0.0.1", server.PORT, timeout=5)
                    try:
                        connection.request("POST", route, body=None, headers={**headers, "Content-Length": size})
                        response = connection.getresponse()
                        self.assertEqual(response.status, expected)
                        response.read()
                    finally:
                        connection.close()
            for body in (b"null", b"[]", b"3", b'"text"', b"{torn", b'{"value":NaN}', b'{"value":1e999}', b"\xff"):
                with self.subTest(body=body):
                    status, answer = self.post(route, body, headers)
                    self.assertEqual(status, 400)
                    self.assertNotIn(server.SESSION_TOKEN.encode(), answer)

    def test_static_and_unknown_routes_never_reveal_local_files_or_tokens(self):
        secret = self.root / "synthetic-private.json"
        secret.write_text("SYNTHETIC-NOT-PUBLIC-RECORD", encoding="utf-8")
        for route in (
            "/",
            "/madison-document-writer.html",
            "/madison-reports.html",
            "/synthetic-private.json",
            "/../synthetic-private.json",
            "/%2e%2e/synthetic-private.json",
            "/.helper-session.json",
            "/case-folder.txt",
        ):
            with self.subTest(route=route):
                status, body = self.get(route, {})
                self.assertIn(status, (200, 403, 404))
                self.assertNotIn(secret.read_bytes(), body)
                self.assertNotIn(server.SESSION_TOKEN.encode(), body)
                self.assertNotIn(server.SESSION_BOOTSTRAP.encode(), body)
        connection = http.client.HTTPConnection("127.0.0.1", server.PORT, timeout=5)
        try:
            connection.request("GET", "/")
            response = connection.getresponse()
            response.read()
            self.assertEqual(response.getheader("X-Content-Type-Options"), "nosniff")
            self.assertIn("no-store", response.getheader("Cache-Control"))
            self.assertIsNone(response.getheader("Access-Control-Allow-Origin"))
        finally:
            connection.close()

    def test_traversal_and_linked_case_files_are_refused_without_reading_the_target(self):
        folder = self.root / "cases"
        folder.mkdir()
        target = self.root / "outside.json"
        target.write_text('{"private":"SYNTHETIC-PRIVATE-CASE"}', encoding="utf-8")
        (folder / "linked.json").symlink_to(target)
        before = target.read_bytes()
        headers = {"X-DocWriter-Token": server.SESSION_TOKEN}
        with patch.object(server, "case_dir", return_value=folder):
            for name in ("../outside.json", "..\\outside.json", str(target), "NUL.json", "secret.json:stream", "linked.json"):
                with self.subTest(name=name):
                    status, answer = self.get("/cases/open?name=" + quote(name, safe=""), headers)
                    self.assertIn(status, (400, 404))
                    self.assertNotIn(b"SYNTHETIC-PRIVATE-CASE", answer)
                    self.assertEqual(target.read_bytes(), before)

    def test_a_status_proof_cannot_be_replayed_for_a_different_challenge(self):
        first, second = "a" * 32, "b" * 32
        proofs = []
        for challenge in (first, second):
            code, body = self.get("/dw-status?challenge=" + challenge, {})
            self.assertEqual(code, 200)
            data = json.loads(body)
            # The public status may prove possession of the per-user master, but must never disclose it.
            self.assertNotIn(server.SESSION_TOKEN.encode(), body)
            self.assertEqual(set(data), {"ok", "version", "ready", "proof"})
            self.assertEqual(data["proof"], helper_session.status_proof(server.SESSION_TOKEN, challenge))
            proofs.append(data["proof"])
        a, b = proofs
        self.assertNotEqual(a, b)
        self.assertEqual(len(a), hashlib.sha256().digest_size * 2)


class LoggingBoundaries(unittest.TestCase):
    def test_structured_logs_keep_only_the_error_class_not_record_or_secret_text(self):
        events = []

        class Capture:
            def info(self, message):
                events.append(json.loads(message))

        private = "SYNTHETIC-case-path-and-token-never-log"
        with patch.object(helper_logging, "_LOGGER", Capture()):
            helper_logging.record("case-save", "failed", 1.25, ValueError(private))
            helper_logging.record(private, "failed", error=RuntimeError(private))
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0]["errorClass"], "ValueError")
        self.assertNotIn(private, json.dumps(events))
        self.assertEqual(set(events[0]), {"at", "operation", "status", "durationMs", "errorClass"})


if __name__ == "__main__":
    unittest.main()
