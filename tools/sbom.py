"""Software bill of materials for the program and its development toolchain (item 8 of the December 5, 2026 backlog).

Writes a deterministic CycloneDX 1.6 JSON document, offline and from checked-in inputs only:

- every npm package in package-lock.json, with its registry integrity hash (all are development-only);
- every pinned requirement in the four Python manifests, with the hashes the manifest requires;
- the vendored helper wheels and the vendored rfc8785 source, by file hash, cross-checked against the hash-locked
  runtime requirements;
- the vendored browser assets (Leaflet script and styles, the language-access font) and their licenses;
- the runtime prerequisites: the CI-pinned Node.js and CPython, the Chromium revision the pinned Playwright drives,
  and the City-provided platform (Windows, Microsoft Edge or Google Chrome, Outlook), which this repository does not pin.

Each component carries a `madison:use` property: `deployed` (reaches a City PC), `development` (tests, build and CI
only), `analysis` (diagnostic measurement only) or `platform` (provided by the City). Reachability is measured, not
assumed: --check fails when the helper imports a third-party module the runtime lock does not cover, or a browser
module imports a package. --check also fails when any lockfile package, pinned requirement or vendored file is missing
from the document, or a vendored wheel's hash is not one the runtime lock allows.

The document has no timestamp, so the same inputs always give the same bytes; its serial number is derived from them.
Advisories and registry provenance are checked separately (tools/check_dependency_advisories.py and the dependency
review in docs/developer/DEPENDENCY-SECURITY.md); this tool does not use the network.
"""

import argparse
import ast
import base64
import hashlib
import json
from pathlib import Path
import re
import sys
import subprocess
import uuid

ROOT = Path(__file__).resolve().parents[1]
PYTHON_MANIFESTS = {
    "requirements-bootstrap.txt": "development",
    "requirements-dev.txt": "development",
    "helper/requirements-runtime.txt": "deployed",
    "tools/analysis-requirements.txt": "analysis",
}
RUNTIME_LOCK = "helper/requirements-runtime.txt"
VENDORED_ASSETS = {
    "app/assets/leaflet.js": ("leaflet", "app/assets/LEAFLET-LICENSE.txt", "BSD-2-Clause"),
    "app/assets/leaflet.css": ("leaflet", "app/assets/LEAFLET-LICENSE.txt", "BSD-2-Clause"),
    "app/assets/language-access.woff": ("noto-sans-sc-subset", "app/assets/NOTO-SANS-SC-LICENSE.txt", "OFL-1.1"),
}
# Local changes to vendored files, recorded so a byte comparison with the upstream release is explained.
LOCAL_MODIFICATIONS = {
    "app/assets/leaflet.css": "Four declarations differ from the Leaflet 1.9.4 npm release: three url(images/...) background images and "
    "the legacy VML behavior are set to none, so the offline page requests no file that is not shipped.",
}
PLATFORM = (
    ("Microsoft Windows", "City-managed PC operating system; native behavior is accepted separately"),
    ("Microsoft Edge or Google Chrome", "City-managed browser that opens the program pages"),
    ("Microsoft Outlook", "City-managed mail client used for document delivery"),
)
REQUIREMENT = re.compile(r"^([A-Za-z0-9][A-Za-z0-9._-]*)==([^\s;\\]+)")


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def prop(**values):
    return [{"name": "madison:" + k, "value": str(v)} for k, v in sorted(values.items())]


def normalized(name):
    return re.sub(r"[-_.]+", "-", name).lower()


# ---------------------------------------------------------------- npm
def npm_components(root):
    lock = json.loads((root / "package-lock.json").read_text(encoding="utf-8"))
    components = []
    for key, entry in sorted(lock["packages"].items()):
        if not key:
            continue
        name = key.split("node_modules/")[-1]
        algorithm, _, digest = entry.get("integrity", "").partition("-")
        if algorithm not in ("sha256", "sha384", "sha512") or not digest:
            raise ValueError("Missing or unsupported npm registry integrity: " + key)
        raw_digest = base64.b64decode(digest, validate=True)
        if len(raw_digest) != hashlib.new(algorithm).digest_size:
            raise ValueError("Invalid npm registry integrity length: " + key)
        component = {
            "type": "library",
            "bom-ref": "npm:" + key,
            "name": name,
            "version": entry["version"],
            "purl": "pkg:npm/" + name.replace("@", "%40", 1) + "@" + entry["version"],
            "scope": "excluded" if entry.get("dev") else "required",
            "properties": prop(
                use="development" if entry.get("dev") else "deployed", source="package-lock.json", optional=bool(entry.get("optional"))
            ),
        }
        if digest:
            component["hashes"] = [{"alg": algorithm.upper().replace("SHA", "SHA-"), "content": raw_digest.hex()}]
        if entry.get("license"):
            component["licenses"] = [{"expression": entry["license"]}]
        if entry.get("resolved"):
            component["externalReferences"] = [{"type": "distribution", "url": entry["resolved"]}]
        components.append(component)
    return components


# ---------------------------------------------------------------- Python
def python_requirements(text):
    """(name, version, [sha256, ...]) for each pinned requirement, joining continuation lines."""
    joined = re.sub(r"\\\s*\n", " ", text)
    rows = []
    for line in joined.splitlines():
        line = line.split("#", 1)[0].strip()
        if not line or line.startswith("--"):
            continue
        match = REQUIREMENT.match(line)
        if not match:
            raise ValueError("Unpinned or unrecognized requirement: " + line)
        rows.append((match.group(1), match.group(2), re.findall(r"--hash=sha256:([0-9a-f]{64})", line)))
    return rows


def python_components(root):
    components = []
    for manifest, use in PYTHON_MANIFESTS.items():
        for name, version, hashes in python_requirements((root / manifest).read_text(encoding="utf-8")):
            components.append(
                {
                    "type": "library",
                    "bom-ref": "pypi:" + manifest + ":" + normalized(name),
                    "name": name,
                    "version": version,
                    "purl": "pkg:pypi/" + normalized(name) + "@" + version,
                    "scope": "required" if use == "deployed" else "excluded",
                    "hashes": [{"alg": "SHA-256", "content": h} for h in sorted(hashes)],
                    "properties": prop(use=use, source=manifest, allowedArtifacts=len(hashes)),
                }
            )
    return components


def wheel_identity(path):
    name, version = path.name.split("-")[:2]
    return normalized(name), version


def vendored_components(root):
    allowed = {normalized(n): (v, set(h)) for n, v, h in python_requirements((root / RUNTIME_LOCK).read_text(encoding="utf-8"))}
    components = []
    for path in sorted((root / "helper/vendor/wheels").glob("*.whl")):
        name, version = wheel_identity(path)
        digest = sha256(path)
        locked = allowed.get(name, ("", set()))
        components.append(
            {
                "type": "library",
                "bom-ref": "vendored:" + path.relative_to(root).as_posix(),
                "name": name,
                "version": version,
                "purl": "pkg:pypi/" + name + "@" + version,
                "scope": "required",
                "hashes": [{"alg": "SHA-256", "content": digest}],
                "properties": prop(
                    use="deployed",
                    source=path.relative_to(root).as_posix(),
                    lockedByRuntime=locked[0] == version and digest in locked[1],
                ),
            }
        )
    source = root / "helper/vendor/python"
    for info in sorted(source.glob("*.dist-info")):
        name, version = info.name[: -len(".dist-info")].rsplit("-", 1)
        package = source / name
        files = sorted(p for p in package.rglob("*") if p.is_file() and "__pycache__" not in p.parts)
        components.append(
            {
                "type": "library",
                "bom-ref": "vendored-source:" + name,
                "name": name,
                "version": version,
                "purl": "pkg:pypi/" + normalized(name) + "@" + version,
                "scope": "required",
                "hashes": [{"alg": "SHA-256", "content": hashlib.sha256(b"".join(sha256(p).encode() for p in files)).hexdigest()}],
                "properties": prop(
                    use="deployed",
                    source=package.relative_to(root).as_posix(),
                    files=" ".join(p.relative_to(root).as_posix() + "=" + sha256(p) for p in files),
                    license=(info / "LICENSE").relative_to(root).as_posix(),
                ),
            }
        )
    return components


def asset_components(root):
    components = []
    for relative, (name, license_file, license_id) in VENDORED_ASSETS.items():
        path = root / relative
        version = ""
        match = re.search(r"Leaflet (\d+\.\d+\.\d+)", path.read_text(encoding="utf-8", errors="ignore")[:400]) if path.suffix == ".js" else None
        if match:
            version = match.group(1)
        components.append(
            {
                "type": "file" if path.suffix != ".js" else "library",
                "bom-ref": "asset:" + relative,
                "name": name,
                **({"version": version, "purl": "pkg:npm/" + name + "@" + version} if version else {}),
                "scope": "required",
                "hashes": [{"alg": "SHA-256", "content": sha256(path)}],
                "licenses": [{"expression": license_id}],
                "properties": prop(
                    use="deployed",
                    source=relative,
                    license=license_file,
                    licenseSha256=sha256(root / license_file),
                    **({"modification": LOCAL_MODIFICATIONS[relative]} if relative in LOCAL_MODIFICATIONS else {}),
                ),
            }
        )
    return components


# ---------------------------------------------------------------- runtime prerequisites
def workflow_pin(root, key):
    pins = set()
    for path in sorted((root / ".github/workflows").glob("*.yml")):
        pins.update(re.findall(r"(?m)^\s*" + key + r":\s*['\"]?(\d+\.\d+\.\d+)", path.read_text(encoding="utf-8")))
    if len(pins) != 1:
        raise ValueError(key + " is not pinned to exactly one version across workflows: " + ", ".join(sorted(pins)))
    return pins.pop()


def runtime_components(root):
    playwright = json.loads((root / "node_modules/playwright-core/browsers.json").read_text(encoding="utf-8"))
    chromium = next(b for b in playwright["browsers"] if b["name"] == "chromium")
    components = [
        {
            "type": "platform",
            "bom-ref": "runtime:node",
            "name": "Node.js",
            "version": workflow_pin(root, "node-version"),
            "scope": "excluded",
            "properties": prop(use="development", source=".github/workflows node-version"),
        },
        {
            "type": "platform",
            "bom-ref": "runtime:cpython",
            "name": "CPython",
            "version": workflow_pin(root, "python-version"),
            "scope": "required",
            "properties": prop(use="deployed", source=".github/workflows python-version", note="helper runtime; wheels target cp314"),
        },
        {
            "type": "application",
            "bom-ref": "runtime:chromium",
            "name": "Chromium (Chrome for Testing)",
            "version": chromium["browserVersion"],
            "scope": "excluded",
            "properties": prop(use="development", source="node_modules/playwright-core/browsers.json", revision=chromium["revision"]),
        },
    ]
    for name, note in PLATFORM:
        components.append(
            {
                "type": "platform",
                "bom-ref": "platform:" + normalized(name),
                "name": name,
                "scope": "required",
                "properties": prop(use="platform", note=note),
            }
        )
    return components


# ---------------------------------------------------------------- reachability
def helper_third_party_imports(root):
    """Top-level modules the helper imports that are neither standard library, helper modules nor generated identity."""
    local = {p.stem for p in (root / "helper").glob("*.py")} | {"runtime_identity"}
    found = set()
    for path in sorted((root / "helper").glob("*.py")):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Import):
                names = [a.name for a in node.names]
            elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
                names = [node.module]
            else:
                continue
            found.update(n.split(".")[0] for n in names if n.split(".")[0] not in local and n.split(".")[0] not in sys.stdlib_module_names)
    return sorted(found)


def browser_import_inventory(root):
    """Inspect real JavaScript syntax, including comments/templates and unresolved dynamic references."""
    result = subprocess.run(
        ["node", str(ROOT / "tools/browser_imports.cjs"), str(root)],
        capture_output=True,
        encoding="utf-8",
        check=True,
        timeout=30,
    )
    data = json.loads(result.stdout)
    if not isinstance(data, dict) or any(
        not isinstance(data.get(k), list) or any(not isinstance(s, str) for s in data[k]) for k in ("packages", "unresolved")
    ):
        raise ValueError("Browser import inventory returned incomplete data")
    return data


def browser_package_imports(root, inventory=None):
    return (browser_import_inventory(root) if inventory is None else inventory)["packages"]


# ---------------------------------------------------------------- document
def document(root=ROOT):
    return _document(root, browser_import_inventory(root))


def _document(root, browser):
    version = json.loads((root / "package.json").read_text(encoding="utf-8"))["version"]
    components = npm_components(root) + python_components(root) + vendored_components(root) + asset_components(root) + runtime_components(root)
    body = {
        "bomFormat": "CycloneDX",
        "specVersion": "1.6",
        "version": 1,
        "metadata": {
            "component": {"type": "application", "bom-ref": "madison-document-writer", "name": "madison-document-writer", "version": version},
            "properties": prop(
                helperThirdPartyImports=" ".join(helper_third_party_imports(root)),
                browserPackageImports=" ".join(browser_package_imports(root, browser)) or "none",
                **({"browserUnresolvedImports": " | ".join(browser["unresolved"])} if browser["unresolved"] else {}),
            ),
        },
        "components": components,
    }
    serial = uuid.UUID(hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()[:32])
    return {"bomFormat": body.pop("bomFormat"), "specVersion": body.pop("specVersion"), "serialNumber": "urn:uuid:" + str(serial), **body}


def problems(bom, root=ROOT):
    """Why the document is not a complete and consistent inventory of the checked-in inputs ([] when it is)."""
    refs = {c["bom-ref"]: c for c in bom["components"]}
    found = []
    lock = json.loads((root / "package-lock.json").read_text(encoding="utf-8"))
    found += ["npm package missing: " + k for k in lock["packages"] if k and "npm:" + k not in refs]
    for manifest in PYTHON_MANIFESTS:
        for name, _, hashes in python_requirements((root / manifest).read_text(encoding="utf-8")):
            if "pypi:" + manifest + ":" + normalized(name) not in refs:
                found.append("Python requirement missing: " + manifest + " " + name)
            if not hashes:
                found.append("Python requirement without a hash: " + manifest + " " + name)
    for path in sorted((root / "helper/vendor/wheels").glob("*.whl")):
        component = refs.get("vendored:" + path.relative_to(root).as_posix())
        if not component:
            found.append("vendored wheel missing: " + path.name)
        elif {"name": "madison:lockedByRuntime", "value": "True"} not in component["properties"]:
            found.append("vendored wheel is not one the runtime lock allows: " + path.name)
    locked = {normalized(n) for n, _, _ in python_requirements((root / RUNTIME_LOCK).read_text(encoding="utf-8"))}
    found += [
        "runtime requirement has no vendored wheel: " + n
        for n in sorted(locked - {wheel_identity(p)[0] for p in (root / "helper/vendor/wheels").glob("*.whl")})
    ]
    found += ["vendored asset missing: " + a for a in VENDORED_ASSETS if "asset:" + a not in refs]
    found += [
        "helper imports a module the runtime lock does not cover: " + m for m in helper_third_party_imports(root) if normalized(m) not in locked
    ]
    browser = browser_import_inventory(root)
    found += ["browser module imports a package: " + m for m in browser_package_imports(root, browser)]
    found += ["browser module has an unresolved import: " + m for m in browser["unresolved"]]
    return found + inventory_consistency(bom, _document(root, browser))


def inventory_consistency(bom, expected):
    """Check values and non-lockfile entries too; an existing reference alone is not a consistency check."""
    refs = {c["bom-ref"]: c for c in bom["components"]}
    wanted = {c["bom-ref"]: c for c in expected["components"]}
    found = ["duplicate component references"] if len(refs) != len(bom["components"]) else []
    for ref, component in wanted.items():
        if ref in refs and refs[ref] != component:
            found.append("component differs from current inputs: " + ref)
        elif ref not in refs and not ref.startswith(("npm:", "pypi:", "asset:", "vendored:")):
            found.append("component missing: " + ref)
    found += ["unexpected component: " + ref for ref in sorted(refs.keys() - wanted.keys())]
    found += [
        "document metadata differs from current inputs: " + key
        for key in ("bomFormat", "specVersion", "version", "serialNumber", "metadata")
        if bom.get(key) != expected[key]
    ]
    return found


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--out", default=str(ROOT / "build/sbom/madison-document-writer.cdx.json"))
    parser.add_argument("--check", action="store_true", help="fail when the inventory is incomplete or inconsistent")
    args = parser.parse_args(argv)
    bom = document()
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(bom, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    uses = {}
    for component in bom["components"]:
        use = next(p["value"] for p in component["properties"] if p["name"] == "madison:use")
        uses[use] = uses.get(use, 0) + 1
    print(f"SBOM: {len(bom['components'])} components ({', '.join(f'{k} {v}' for k, v in sorted(uses.items()))}) written to {out}")
    found = problems(bom) if args.check else []
    for problem in found:
        print("PROBLEM " + problem)
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
