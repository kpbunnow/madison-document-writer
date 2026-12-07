"""Read-only dependency advisory and patch-level report; it never edits manifests or suppresses a finding.

Covers every hash-pinned Python manifest (bootstrap, development, helper runtime and analysis), the vendored Leaflet
library, and the Node and CPython patch levels pinned by CI. npm packages are audited separately with
`npm audit --package-lock-only`. Exit status: 0 no findings, 1 findings, 2 a source could not be checked. A source that
could not be checked is never reported as clean.
"""

import argparse
import json
import http.client
import os
from pathlib import Path
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
PYTHON_MANIFESTS = (
    "requirements-bootstrap.txt",
    "requirements-dev.txt",
    "helper/requirements-runtime.txt",
    "tools/analysis-requirements.txt",
)
WORKFLOWS = ".github/workflows"
LEAFLET = "app/assets/leaflet.js"
PYPI = "https://pypi.org/pypi/{name}/{version}/json"
NODE_INDEX = "https://nodejs.org/dist/index.json"
PYTHON_VERSIONS = "https://raw.githubusercontent.com/actions/python-versions/main/versions-manifest.json"
NPM_BULK = "https://registry.npmjs.org/-/npm/v1/security/advisories/bulk"
DEPENDABOT = "https://api.github.com/repos/{repository}/dependabot/alerts?state=open&per_page=100"
# 100 pages of 100 alerts. A longer list is reported as not read completely, never as a complete one.
DEPENDABOT_MAX_PAGES = 100


class Unavailable(Exception):
    """A source could not be read; this is never treated as an empty result."""


def fetch_json(url, data=None, headers=None):
    request = urllib.request.Request(url, data=data, headers={"User-Agent": "dependency-advisory-check", **(headers or {})})
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        raise Unavailable(url + ": HTTP " + str(error.code)) from error
    except (OSError, http.client.HTTPException, json.JSONDecodeError) as error:
        raise Unavailable(url + ": " + str(error)) from error


def python_pins(text):
    """Exact `name==version` requirements; hash and continuation lines are not requirements."""
    pins = []
    for line in text.splitlines():
        line = line.split("#", 1)[0].strip()
        if not line or line.startswith("--"):
            continue
        match = re.match(r"^([A-Za-z0-9][A-Za-z0-9._-]*)==([^\s;\\]+)", line)
        if not match:
            raise ValueError("Unpinned or unrecognized requirement: " + line)
        pins.append((match.group(1), match.group(2)))
    return pins


def python_findings(root, fetch):
    findings = []
    for manifest in PYTHON_MANIFESTS:
        for name, version in python_pins((root / manifest).read_text(encoding="utf-8")):
            data = fetch(PYPI.format(name=name, version=version))
            if not isinstance(data, dict) or not isinstance(data.get("info"), dict) or data["info"].get("version") != version:
                raise Unavailable("PyPI returned another version for " + name + "==" + version)
            vulnerabilities = data.get("vulnerabilities")
            if not isinstance(vulnerabilities, list) or any(not isinstance(item, dict) for item in vulnerabilities):
                raise Unavailable("PyPI returned incomplete advisory data for " + name + "==" + version)
            for vulnerability in vulnerabilities:
                if vulnerability.get("withdrawn"):
                    continue
                findings.append(
                    {
                        "kind": "python-advisory",
                        "manifest": manifest,
                        "package": name,
                        "version": version,
                        "id": vulnerability.get("id"),
                        "aliases": vulnerability.get("aliases") or [],
                        "fixedIn": vulnerability.get("fixed_in") or [],
                    }
                )
    return findings


def workflow_pins(root, key):
    pins = set()
    for path in sorted((root / WORKFLOWS).glob("*.yml")):
        pins.update(
            match[1]
            for match in re.findall(r"(?m)^\s*" + re.escape(key) + r":\s*(['\"]?)(\d+\.\d+\.\d+)\1\s*(?:#.*)?$", path.read_text(encoding="utf-8"))
        )
    return sorted(pins)


def version_key(version):
    return tuple(int(part) for part in version.lstrip("v").split("."))


def require_runtime_index(pins, index, flag):
    """An empty, malformed or unrelated answer cannot prove the pinned runtime is current."""
    if not isinstance(index, list) or any(
        not isinstance(entry, dict) or not isinstance(entry.get("version"), str) or not isinstance(entry.get(flag), bool) for entry in index
    ):
        raise Unavailable("The runtime release index has an invalid shape")
    known = {entry["version"].removeprefix("v") for entry in index}
    if not pins or set(pins) - known:
        raise Unavailable("The runtime release index does not confirm every pinned version")


def node_findings(pins, index):
    require_runtime_index(pins, index, "security")
    findings = []
    for pinned in pins:
        line = version_key(pinned)[0]
        newer = [
            entry["version"].lstrip("v")
            for entry in index
            if re.fullmatch(r"v\d+\.\d+\.\d+", entry.get("version", ""))
            and version_key(entry["version"])[0] == line
            and version_key(entry["version"]) > version_key(pinned)
            and entry.get("security")
        ]
        if newer:
            findings.append({"kind": "node-security-release", "pinned": pinned, "newerSecurityReleases": sorted(newer, key=version_key)})
    return findings


def python_runtime_findings(pins, manifest):
    require_runtime_index(pins, manifest, "stable")
    findings = []
    for pinned in pins:
        series = version_key(pinned)[:2]
        newer = [
            entry["version"]
            for entry in manifest
            if entry.get("stable")
            and re.fullmatch(r"\d+\.\d+\.\d+", entry.get("version", ""))
            and version_key(entry["version"])[:2] == series
            and version_key(entry["version"]) > version_key(pinned)
        ]
        if newer:
            findings.append({"kind": "cpython-maintenance-release", "pinned": pinned, "newerReleases": sorted(newer, key=version_key)})
    return findings


def leaflet_findings(root, fetch):
    match = re.search(r"Leaflet (\d+\.\d+\.\d+)", (root / LEAFLET).read_text(encoding="utf-8")[:400])
    if not match:
        raise ValueError(LEAFLET + " does not declare its Leaflet version")
    version = match.group(1)
    advisories = fetch(NPM_BULK, json.dumps({"leaflet": [version]}).encode(), {"Content-Type": "application/json"})
    if (
        not isinstance(advisories, dict)
        or not isinstance(advisories.get("leaflet", []), list)
        or any(not isinstance(item, dict) for item in advisories.get("leaflet", []))
    ):
        raise Unavailable("npm returned invalid Leaflet advisory data")
    return [
        {"kind": "vendored-advisory", "file": LEAFLET, "package": "leaflet", "version": version, "id": item.get("url"), "title": item.get("title")}
        for item in advisories.get("leaflet", [])
    ]


class _RefuseRedirect(urllib.request.HTTPRedirectHandler):
    """The alert request carries the token, so it is never sent on to another address."""

    def redirect_request(self, *_redirect):
        raise Unavailable("GitHub redirected the alert request; it was not followed")


def fetch_alert_page(url, headers):
    """One page of alerts and its Link header. Redirects are refused, and errors never include the token."""
    request = urllib.request.Request(url, headers={"User-Agent": "dependency-advisory-check", **headers})
    try:
        with urllib.request.build_opener(_RefuseRedirect).open(request, timeout=60) as response:
            return json.load(response), response.headers.get("Link")
    except urllib.error.HTTPError as error:
        raise Unavailable(url + ": HTTP " + str(error.code)) from error
    except (OSError, http.client.HTTPException, json.JSONDecodeError) as error:
        raise Unavailable(url + ": " + str(error)) from error


def next_alert_page(link, repository):
    """The next page on the fixed alert endpoint, or None on the last page.

    Only the cursor is taken from GitHub's Link header. The address is rebuilt from DEPENDABOT, so a link to another
    host, repository or path is refused rather than followed with the token.
    """
    if link is None:
        return None
    if not isinstance(link, str):
        raise Unavailable("GitHub returned an unreadable pagination link")
    for part in link.split(","):
        target, _, params = part.partition(";")
        if not re.search(r'\brel="next"', params):
            continue
        parsed = urllib.parse.urlsplit(target.strip().removeprefix("<").removesuffix(">"))
        query = urllib.parse.parse_qs(parsed.query)
        expected = "/repos/" + repository + "/dependabot/alerts"
        cursors = query.get("after", [])
        if (parsed.scheme, parsed.netloc, parsed.path) != ("https", "api.github.com", expected) or len(cursors) != 1 or not cursors[0]:
            raise Unavailable("GitHub returned an unexpected pagination link; it was not followed")
        return DEPENDABOT.format(repository=repository) + "&after=" + urllib.parse.quote(cursors[0], safe="")
    return None


def _valid_alerts(alerts):
    return isinstance(alerts, list) and not any(
        not isinstance(a, dict)
        or not isinstance(a.get("dependency"), dict)
        or not isinstance(a["dependency"].get("package"), dict)
        or not isinstance(a["dependency"]["package"].get("name"), str)
        or not isinstance(a.get("security_advisory"), dict)
        or not isinstance(a["security_advisory"].get("ghsa_id"), str)
        for a in alerts
    )


def dependabot_status(fetch_page, repository, token):
    """Every open Dependabot alert across all pages, or an explicit statement that they could not all be read."""
    if not repository or not token:
        return {"available": False, "reason": "no repository token was provided"}
    headers = {"Authorization": "Bearer " + token, "Accept": "application/vnd.github+json"}
    url, alerts, seen = DEPENDABOT.format(repository=repository), [], set()
    try:
        while url is not None:
            if len(seen) == DEPENDABOT_MAX_PAGES:
                return {"available": False, "reason": "more than " + str(DEPENDABOT_MAX_PAGES) + " pages of alerts; the list was not read completely"}
            if url in seen:
                return {"available": False, "reason": "GitHub repeated a pagination link; the list was not read completely"}
            seen.add(url)
            page, link = fetch_page(url, headers)
            if not _valid_alerts(page):
                return {"available": False, "reason": "GitHub returned invalid Dependabot alert data"}
            alerts.extend(page)
            url = next_alert_page(link, repository)
    except Unavailable as error:
        return {"available": False, "reason": str(error)}
    return {
        "available": True,
        "openAlerts": [
            {
                "package": a["dependency"]["package"]["name"],
                "manifest": a["dependency"].get("manifest_path"),
                "advisory": a["security_advisory"]["ghsa_id"],
            }
            for a in alerts
        ],
    }


def report(root, fetch, repository=None, token=None, fetch_page=None):
    findings, unavailable = [], []
    for label, check in (
        ("PyPI advisories", lambda: python_findings(root, fetch)),
        ("Node release index", lambda: node_findings(workflow_pins(root, "node-version"), fetch(NODE_INDEX))),
        ("CPython release manifest", lambda: python_runtime_findings(workflow_pins(root, "python-version"), fetch(PYTHON_VERSIONS))),
        ("vendored Leaflet advisories", lambda: leaflet_findings(root, fetch)),
    ):
        try:
            findings.extend(check())
        except Unavailable as error:
            unavailable.append(label + ": " + str(error))
    if fetch_page is None:
        # A fetch without response headers sees one page; the synthetic tests use this form.
        def fetch_page(url, headers):
            return fetch(url, None, headers), None

    dependabot = dependabot_status(fetch_page, repository, token)
    findings.extend({"kind": "dependabot-alert", **alert} for alert in dependabot.get("openAlerts", []))
    return {"findings": findings, "unavailable": unavailable, "dependabot": dependabot}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, help="also write the JSON report here")
    args = parser.parse_args()
    result = report(ROOT, fetch_json, os.environ.get("GITHUB_REPOSITORY"), os.environ.get("GITHUB_TOKEN"), fetch_alert_page)
    text = json.dumps(result, indent=2)
    if args.output:
        args.output.write_text(text + "\n", encoding="utf-8")
    print(text)
    # In GitHub Actions the prefixes become run annotations, so the notes stay visible without opening the log.
    marks = ("::warning::", "::error::", "::error::") if os.environ.get("GITHUB_ACTIONS") == "true" else ("", "", "")
    if not result["dependabot"]["available"]:
        print(marks[0] + "Dependabot alerts were not read (" + result["dependabot"]["reason"] + "); this is not an empty alert list.")
    for item in result["unavailable"]:
        print(marks[1] + "NOT CHECKED: " + item)
    for item in result["findings"]:
        print(marks[2] + "FINDING: " + json.dumps(item, sort_keys=True))
    sys.exit(1 if result["findings"] else 2 if result["unavailable"] else 0)


if __name__ == "__main__":
    main()
