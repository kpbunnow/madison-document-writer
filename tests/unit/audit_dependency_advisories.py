"""Dependency advisory monitoring covers every manifest and never reports an unreadable source as clean (synthetic, offline)."""

import http.server
import json
from pathlib import Path
import re
import tempfile
import threading
import unittest
from unittest import mock

import check_dependency_advisories as advisories

ROOT = Path(__file__).resolve().parents[2]
WORKFLOW = "      - uses: x\n        with:\n          node-version: '24.22.3'\n          python-version: '3.14.10'\n"


def fake_tree(folder):
    for manifest in advisories.PYTHON_MANIFESTS:
        (folder / manifest).parent.mkdir(parents=True, exist_ok=True)
    (folder / "requirements-bootstrap.txt").write_text("# comment\npip==26.3 \\\n    --hash=sha256:" + "a" * 64 + "\n", encoding="utf-8")
    (folder / "requirements-dev.txt").write_text(
        "ruff==0.17.6 --hash=sha256:" + "b" * 64 + "\nmypy==1.19.1 --hash=sha256:" + "e" * 64 + "\n", encoding="utf-8"
    )
    (folder / "helper/requirements-runtime.txt").write_text("usaddress==0.5.16 \\\n  --hash=sha256:" + "c" * 64 + "\n", encoding="utf-8")
    (folder / "tools/analysis-requirements.txt").write_text("radon==6.0.1 --hash=sha256:" + "d" * 64 + "\n", encoding="utf-8")
    (folder / ".github/workflows").mkdir(parents=True)
    (folder / ".github/workflows/verify.yml").write_text(WORKFLOW, encoding="utf-8")
    (folder / "app/assets").mkdir(parents=True)
    (folder / "app/assets/leaflet.js").write_text("/* @preserve\n * Leaflet 1.9.4, a JS library\n */\n", encoding="utf-8")


class Responses:
    """Synthetic upstream answers; an unknown URL fails loudly instead of returning an empty result."""

    def __init__(self, **overrides):
        self.calls = []
        self.overrides = overrides

    def __call__(self, url, data=None, headers=None):
        self.calls.append(url)
        for key, value in self.overrides.items():
            if key in url:
                if isinstance(value, Exception):
                    raise value
                return value
        if url.startswith("https://pypi.org/pypi/"):
            name, version = url.split("/")[4:6]
            return {"info": {"version": version}, "vulnerabilities": []}
        if url == advisories.NODE_INDEX:
            return [
                {"version": "v26.0.0-alpha", "security": True},
                {"version": "v24.22.3", "security": True},
                {"version": "v22.30.0", "security": True},
            ]
        if url == advisories.PYTHON_VERSIONS:
            return [{"version": "3.14.10", "stable": True}, {"version": "3.15.0", "stable": True}, {"version": "3.14.11rc1", "stable": False}]
        if url == advisories.NPM_BULK:
            assert json.loads(data) == {"leaflet": ["1.9.4"]}
            return {}
        if "dependabot/alerts" in url:
            return []
        raise AssertionError("unexpected URL " + url)


def alert(name):
    return {"dependency": {"package": {"name": name}, "manifest_path": "requirements-dev.txt"}, "security_advisory": {"ghsa_id": "GHSA-" + name}}


def next_link(cursor, host="api.github.com", repository="owner/repo"):
    base = "https://" + host + "/repos/" + repository + "/dependabot/alerts?state=open&per_page=100"
    return "<" + base + "&after=" + cursor + '>; rel="next", <' + base + '>; rel="first"'


class Pages:
    """Synthetic alert pages: each answer is (body or exception, Link header)."""

    def __init__(self, answers):
        self.answers = list(answers)
        self.calls = []

    def __call__(self, url, headers):
        self.calls.append((url, headers))
        body, link = self.answers.pop(0)
        if isinstance(body, Exception):
            raise body
        return body, link


class DependencyAdvisories(unittest.TestCase):
    def setUp(self):
        self.folder = Path(tempfile.mkdtemp())
        fake_tree(self.folder)

    def test_every_python_manifest_is_queried_by_exact_version(self):
        fetch = Responses()
        result = advisories.report(self.folder, fetch, "owner/repo", "token")
        self.assertEqual(result, {"findings": [], "unavailable": [], "dependabot": {"available": True, "openAlerts": []}})
        for pin in ["pip/26.3", "ruff/0.17.6", "usaddress/0.5.16", "radon/6.0.1", "mypy/1.19.1"]:
            self.assertIn("https://pypi.org/pypi/" + pin + "/json", fetch.calls)

    def test_the_real_manifests_are_all_covered_and_exactly_pinned(self):
        for manifest in advisories.PYTHON_MANIFESTS:
            self.assertTrue(advisories.python_pins((ROOT / manifest).read_text(encoding="utf-8")), manifest)
        dependabot = (ROOT / ".github/dependabot.yml").read_text(encoding="utf-8")
        for directory in ["/", "/helper", "/tools"]:
            self.assertRegex(dependabot, r"(?m)^\s+- " + re.escape(directory) + r"$", directory + " must be monitored")
        self.assertEqual(advisories.workflow_pins(ROOT, "node-version"), ["24.22.3"])
        with self.assertRaises(ValueError):
            advisories.python_pins("requests>=2\n")

    def test_packages_shared_by_development_and_analysis_are_pinned_alike(self):
        # Intentional alignment (DEPENDENCY-SECURITY.md, "Coupled updates"): coverage.py measures both mutation runs
        # (requirements-dev.txt) and diagnostic coverage (tools/analysis-requirements.txt), so the two must agree.
        def pins(name):
            return dict(advisories.python_pins((ROOT / name).read_text(encoding="utf-8")))

        development, analysis = pins("requirements-dev.txt"), pins("tools/analysis-requirements.txt")
        self.assertIn("coverage", set(development) & set(analysis))
        for name in sorted(set(development) & set(analysis)):
            with self.subTest(package=name):
                self.assertEqual(development[name], analysis[name])

    def test_advisories_and_newer_security_releases_are_findings(self):
        vulnerable = {"info": {"version": "0.17.6"}, "vulnerabilities": [{"id": "GHSA-x", "aliases": ["CVE-1"], "fixed_in": ["0.17.7"]}]}
        withdrawn = {"info": {"version": "6.0.1"}, "vulnerabilities": [{"id": "GHSA-y", "withdrawn": "2026-01-01"}]}
        fetch = Responses(
            **{
                "ruff/0.17.6": vulnerable,
                "radon/6.0.1": withdrawn,
                "nodejs.org": [
                    {"version": "v24.22.3", "security": True},
                    {"version": "v24.22.4", "security": True},
                    {"version": "v24.23.0", "security": False},
                ],
                "python-versions": [{"version": "3.14.10", "stable": True}, {"version": "3.14.11", "stable": True}],
                "advisories/bulk": {"leaflet": [{"url": "https://github.com/advisories/GHSA-z", "title": "XSS"}]},
                "dependabot": [
                    {
                        "dependency": {"package": {"name": "pip"}, "manifest_path": "requirements-bootstrap.txt"},
                        "security_advisory": {"ghsa_id": "GHSA-w"},
                    }
                ],
            }
        )
        kinds = [f["kind"] for f in advisories.report(self.folder, fetch, "owner/repo", "token")["findings"]]
        self.assertEqual(kinds, ["python-advisory", "node-security-release", "cpython-maintenance-release", "vendored-advisory", "dependabot-alert"])

    def test_unreadable_sources_are_reported_not_treated_as_clean(self):
        fetch = Responses(**{"nodejs.org": advisories.Unavailable("HTTP 403"), "dependabot": advisories.Unavailable("HTTP 403")})
        result = advisories.report(self.folder, fetch, "owner/repo", "token")
        self.assertEqual(result["unavailable"], ["Node release index: HTTP 403"])
        self.assertEqual(result["dependabot"], {"available": False, "reason": "HTTP 403"})
        self.assertNotIn("openAlerts", result["dependabot"])
        self.assertFalse(advisories.report(self.folder, Responses(), None, None)["dependabot"]["available"])

    def test_pypi_must_answer_for_the_pinned_version(self):
        fetch = Responses(**{"ruff/0.17.6": {"info": {"version": "0.17.7"}, "vulnerabilities": []}})
        self.assertEqual(advisories.report(self.folder, fetch)["unavailable"], ["PyPI advisories: PyPI returned another version for ruff==0.17.6"])

    def test_empty_or_unrelated_runtime_indexes_are_not_clean_evidence(self):
        for key, label, answer in [
            ("nodejs.org", "Node release index", []),
            ("nodejs.org", "Node release index", [{"version": "v22.30.0", "security": True}]),
            ("python-versions", "CPython release manifest", []),
            ("python-versions", "CPython release manifest", [{"version": "3.15.0", "stable": True}]),
        ]:
            with self.subTest(key=key, answer=answer):
                result = advisories.report(self.folder, Responses(**{key: answer}))
                self.assertTrue(any(item.startswith(label + ": ") for item in result["unavailable"]))

    def test_connection_reset_is_recorded_as_an_unavailable_source(self):
        with mock.patch("urllib.request.urlopen", side_effect=ConnectionResetError("connection reset")):
            with self.assertRaises(advisories.Unavailable):
                advisories.fetch_json("https://example.invalid/advisories")

    def test_yaml_quote_styles_do_not_hide_runtime_pins(self):
        path = self.folder / advisories.WORKFLOWS / "verify.yml"
        for quote in ("'", '"', ""):
            with self.subTest(quote=quote):
                path.write_text("node-version: " + quote + "24.22.3" + quote + " # pinned\n", encoding="utf-8")
                self.assertEqual(advisories.workflow_pins(self.folder, "node-version"), ["24.22.3"])

    def test_malformed_release_indexes_are_unavailable(self):
        for answer in ({}, [None], [{"version": None}]):
            with self.subTest(answer=answer):
                with self.assertRaises(advisories.Unavailable):
                    advisories.node_findings(["24.22.3"], answer)

    def test_missing_advisory_fields_are_not_clean_evidence(self):
        for key, answer in [
            ("ruff/0.17.6", {"info": {"version": "0.17.6"}}),
            ("ruff/0.17.6", {"info": {"version": "0.17.6"}, "vulnerabilities": {}}),
            ("nodejs.org", [{"version": "v24.22.3", "security": True}, {"version": "v24.22.4"}]),
            ("python-versions", [{"version": "3.14.10", "stable": True}, {"version": "3.14.11"}]),
            ("advisories/bulk", []),
            ("advisories/bulk", {"leaflet": None}),
        ]:
            with self.subTest(key=key, answer=answer):
                self.assertTrue(advisories.report(self.folder, Responses(**{key: answer}))["unavailable"])
        for answer in ({}, [None]):
            with self.subTest(dependabot=answer):
                status = advisories.dependabot_status(Pages([(answer, None)]), "owner/repo", "token")
                self.assertFalse(status["available"])
                self.assertNotIn("openAlerts", status)

    def test_every_page_of_dependabot_alerts_is_read(self):
        pages = Pages([([alert("a"), alert("b")], next_link("Y3Vyc29yMQ%3D%3D")), ([alert("c")], next_link("Y3Vyc29yMg")), ([], None)])
        status = advisories.dependabot_status(pages, "owner/repo", "token")
        self.assertTrue(status["available"])
        self.assertEqual([a["package"] for a in status["openAlerts"]], ["a", "b", "c"])
        base = advisories.DEPENDABOT.format(repository="owner/repo")
        self.assertEqual([url for url, _ in pages.calls], [base, base + "&after=Y3Vyc29yMQ%3D%3D", base + "&after=Y3Vyc29yMg"])
        # A single page without a next link is the whole list.
        self.assertEqual(
            advisories.dependabot_status(Pages([([alert("a")], '<https://api.github.com/x>; rel="first"')]), "owner/repo", "token")["openAlerts"][0][
                "package"
            ],
            "a",
        )

    def test_a_failure_or_malformed_later_page_is_not_a_partial_clean_list(self):
        for second in (advisories.Unavailable("HTTP 502"), {}, [None], [{"dependency": {}}]):
            with self.subTest(second=second):
                status = advisories.dependabot_status(Pages([([alert("a")], next_link("c1")), (second, None)]), "owner/repo", "token")
                self.assertFalse(status["available"])
                self.assertNotIn("openAlerts", status)

    def test_pagination_links_off_the_alert_endpoint_are_never_followed(self):
        for link in (
            next_link("c1", host="evil.example"),
            next_link("c1", repository="other/repo"),
            next_link("c1").replace("https://", "http://"),
            next_link("c1").replace("/dependabot/alerts", "/dependabot/secrets"),
            '<https://api.github.com/repos/owner/repo/dependabot/alerts?page=2>; rel="next"',
            next_link(""),
            42,
        ):
            with self.subTest(link=link):
                pages = Pages([([alert("a")], link), ([], None)])
                status = advisories.dependabot_status(pages, "owner/repo", "token")
                self.assertFalse(status["available"])
                self.assertEqual(len(pages.calls), 1)
                self.assertNotIn("token", status["reason"])

    def test_a_repeating_or_endless_list_is_reported_as_truncated(self):
        status = advisories.dependabot_status(Pages([([alert("a")], next_link("same")), ([alert("b")], next_link("same"))]), "owner/repo", "token")
        self.assertEqual(status, {"available": False, "reason": "GitHub repeated a pagination link; the list was not read completely"})
        endless = Pages([([alert(str(n))], next_link("c" + str(n))) for n in range(advisories.DEPENDABOT_MAX_PAGES + 1)])
        status = advisories.dependabot_status(endless, "owner/repo", "token")
        self.assertFalse(status["available"])
        self.assertIn("not read completely", status["reason"])
        self.assertEqual(len(endless.calls), advisories.DEPENDABOT_MAX_PAGES)

    def test_the_authenticated_alert_request_never_follows_a_redirect(self):
        class Redirect(http.server.BaseHTTPRequestHandler):
            seen = []

            def do_GET(self):
                Redirect.seen.append(self.headers.get("Authorization"))
                self.send_response(302)
                self.send_header("Location", "http://127.0.0.1:%d/elsewhere" % self.server.server_port)
                self.end_headers()

            def log_message(self, *args):
                pass

        server = http.server.HTTPServer(("127.0.0.1", 0), Redirect)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with self.assertRaises(advisories.Unavailable) as raised:
                advisories.fetch_alert_page("http://127.0.0.1:%d/alerts" % server.server_port, {"Authorization": "Bearer secret-value"})
        finally:
            server.shutdown()
            server.server_close()
        self.assertEqual(Redirect.seen, ["Bearer secret-value"])
        self.assertNotIn("secret-value", str(raised.exception))
        self.assertIn("not followed", str(raised.exception))

    def test_the_command_line_reads_alerts_page_by_page(self):
        with mock.patch.object(
            advisories, "report", return_value={"findings": [], "unavailable": [], "dependabot": {"available": True, "openAlerts": []}}
        ) as report:
            with mock.patch.dict("os.environ", {"GITHUB_REPOSITORY": "owner/repo", "GITHUB_TOKEN": "t"}), mock.patch("sys.argv", ["x"]):
                with mock.patch("builtins.print"), self.assertRaises(SystemExit):
                    advisories.main()
        self.assertIs(report.call_args.args[4], advisories.fetch_alert_page)


if __name__ == "__main__":
    unittest.main()
