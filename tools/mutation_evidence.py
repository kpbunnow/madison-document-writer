"""Source/run binding and structural checks for generated-mutation receipts; not release evidence."""

import hashlib
import importlib.metadata
import json
import os
import platform
import re
import subprocess
from pathlib import Path

from project_layout import checked_file, fingerprint, forbidden_source, staged_files
from release_evidence import source_provenance

FORMAT = "madison-mutmut-report"
VERSION = 1


def requirement(root, name):
    text = (root / "requirements-dev.txt").read_text(encoding="utf-8")
    match = re.search(r"(?m)^" + re.escape(name) + r"==([^\s;]+)", text)
    if not match:
        raise ValueError("mutation tool is not pinned: " + name)
    return match[1]


def deployment_hashes(root, manifest):
    files = {}
    for name, relative in manifest["deploy"].items():
        if Path(name).is_absolute() or "\\" in name or ":" in name or any(p in {"", ".", ".."} for p in name.split("/")):
            raise ValueError("invalid staged deployment target")
        if forbidden_source(relative) and not relative.startswith(("build/generated/", "build/dist/")):
            raise ValueError("forbidden staged deployment source")
        files[name] = hashlib.sha256(checked_file(root, relative).read_bytes()).hexdigest()
    files.update({"vendor/" + name: digest for name, digest in fingerprint(root / "helper/vendor").items()})
    return files


def runtime_inputs(root):
    manifest = json.loads(checked_file(root, "build/generated/runtime-manifest.json").read_text(encoding="utf-8"))
    expected = json.loads(checked_file(root, "tools/runtime-manifest.template.json").read_text(encoding="utf-8"))
    expected.update(json.loads(checked_file(root, "version.json").read_text(encoding="utf-8")))
    if manifest != expected:
        raise ValueError("runtime manifest does not match current source; rebuild before mutation testing")
    generated = {folder + "/" + name: digest for folder in ("build/generated", "build/dist") for name, digest in fingerprint(root / folder).items()}
    return {"generated": generated, "deployment": deployment_hashes(root, manifest)}


def check_stage(source, expected):
    if staged_files(source) != expected:
        raise ValueError("staged helper bytes differ from verified mutation inputs")


def context(root):
    inputs = fingerprint(root)
    source = source_provenance(root, inputs)
    if os.environ.get("GITHUB_RUN_ID") and (not source["sourceCommit"] or source["sourceClean"] is not True):
        raise ValueError("CI mutation evidence requires clean committed source")
    node = subprocess.check_output(["node", "--version"], cwd=root, encoding="utf-8").strip()
    return {
        **source,
        "run": {"id": os.environ.get("GITHUB_RUN_ID", "local"), "attempt": os.environ.get("GITHUB_RUN_ATTEMPT", "local")},
        "toolchain": {
            "python": platform.python_version(),
            "node": node,
            "mutmut": requirement(root, "mutmut"),
            "pytest": requirement(root, "pytest"),
        },
        "configurationSha256": hashlib.sha256((root / "pyproject.toml").read_bytes()).hexdigest(),
        "runtimeInputs": runtime_inputs(root),
    }


def check_installed(evidence):
    for name in ("mutmut", "pytest"):
        if importlib.metadata.version(name) != evidence["toolchain"][name]:
            raise ValueError("installed mutation tool differs from the frozen requirement: " + name)


def output_path(path, root):
    if path is None:
        return
    resolved, root = Path(path).resolve(), Path(root).resolve()
    if resolved.is_relative_to(root) and not resolved.is_relative_to(root / "build"):
        raise ValueError("mutation reports belong under build/ or outside maintained source")


def invalidate(path, root):
    output_path(path, root)
    if path is not None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"format": FORMAT, "version": VERSION, "passed": False, "status": "running"}) + "\n", encoding="utf-8")


def envelope(modules, base, passed, evidence):
    return {"format": FORMAT, "version": VERSION, "status": "completed", "passed": passed, "base": base, "modules": modules, "evidence": evidence}


def check_envelope(report, expected, base):
    if (
        not isinstance(report, dict)
        or report.get("format") != FORMAT
        or (type(report.get("version")) is not int or report.get("version") != VERSION)
        or report.get("status") != "completed"
    ):
        raise ValueError("incomplete or unsupported mutation receipt")
    if json.dumps(report.get("evidence"), sort_keys=True) != json.dumps(expected, sort_keys=True) or report.get("base") != base:
        raise ValueError("mutation receipt source, configuration, toolchain, scope or run mismatch")
    if type(report.get("passed")) is not bool or not isinstance(report.get("modules"), dict):
        raise ValueError("malformed mutation receipt")


def counts(module):
    value = module.get("counts")
    if not isinstance(value, dict) or not all(isinstance(k, str) and type(n) is int and n >= 0 for k, n in value.items()):
        raise ValueError("invalid mutation status counts")
    return value


def not_killed(module, value, detected):
    entries = value.get("notKilled")
    if not isinstance(entries, list):
        raise TypeError("missing mutation survivor list")
    seen, found = set(), {}
    for entry in entries:
        if not isinstance(entry, list) or len(entry) != 2 or not all(isinstance(v, str) for v in entry):
            raise ValueError("malformed mutation survivor")
        status, name = entry
        if status in detected or not name.startswith(module + ".") or name in seen:
            raise ValueError("invalid or duplicated mutation survivor")
        seen.add(name)
        found[status] = found.get(status, 0) + 1
    expected = {s: n for s, n in counts(value).items() if s not in detected and n}
    if found != expected:
        raise ValueError("mutation survivor list differs from its counts")
    return entries
