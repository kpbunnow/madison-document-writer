"""The software bill of materials (tools/sbom.py) is complete for the checked-in inputs, deterministic, and its
check names each kind of gap: a missing package or requirement, an unhashed requirement, a vendored wheel the runtime
lock does not allow, a runtime requirement without a wheel, and third-party code reached by the helper or the page."""

import json
from pathlib import Path
import shutil
import tempfile
import unittest

import sbom

ROOT = Path(sbom.ROOT)
INPUTS = [
    "package.json",
    "package-lock.json",
    "requirements-bootstrap.txt",
    "requirements-dev.txt",
    "tools/analysis-requirements.txt",
    "node_modules/playwright-core/browsers.json",
    ".github/workflows",
    "helper",
    "app/modules",
    *sbom.VENDORED_ASSETS,
    *{license for _, license, _ in sbom.VENDORED_ASSETS.values()},
]


def use(component):
    return next(p["value"] for p in component["properties"] if p["name"] == "madison:use")


class Inventory(unittest.TestCase):
    def test_the_repository_inventory_is_complete_and_deterministic(self):
        bom = sbom.document()
        self.assertEqual(sbom.problems(bom), [])
        self.assertEqual(json.dumps(bom, sort_keys=True), json.dumps(sbom.document(), sort_keys=True))
        self.assertEqual((bom["bomFormat"], bom["specVersion"]), ("CycloneDX", "1.6"))
        refs = [c["bom-ref"] for c in bom["components"]]
        self.assertEqual(len(refs), len(set(refs)), "every component has its own reference")
        deployed = sorted({(c["name"], c.get("version", "")) for c in bom["components"] if use(c) == "deployed"})
        self.assertIn(("rfc8785", "0.1.4"), deployed)
        self.assertIn(("usaddress", "0.5.16"), deployed)
        self.assertIn(("leaflet", "1.9.4"), deployed)
        self.assertTrue(all(use(c) == "development" for c in bom["components"] if c["bom-ref"].startswith("npm:")), "no npm code ships")
        self.assertTrue(all(c.get("hashes") for c in bom["components"] if c["bom-ref"].startswith(("npm:", "pypi:", "vendored", "asset:"))))
        properties = {p["name"]: p["value"] for p in bom["metadata"]["properties"]}
        self.assertEqual(properties, {"madison:browserPackageImports": "none", "madison:helperThirdPartyImports": "rfc8785 usaddress"})

    def test_npm_integrity_is_recorded_as_hex(self):
        lock = json.loads((ROOT / "package-lock.json").read_text(encoding="utf-8"))["packages"]
        component = next(c for c in sbom.npm_components(ROOT) if c["name"] == "esbuild")
        algorithm, digest = lock["node_modules/esbuild"]["integrity"].split("-", 1)
        self.assertEqual(component["hashes"], [{"alg": "SHA-512", "content": sbom.base64.b64decode(digest).hex()}])
        self.assertEqual(algorithm, "sha512")


class Gaps(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp(prefix="dw-sbom-"))
        self.addCleanup(shutil.rmtree, self.root, True)
        for relative in INPUTS:
            source, target = ROOT / relative, self.root / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            if source.is_dir():
                shutil.copytree(source, target, ignore=shutil.ignore_patterns("__pycache__"))
            else:
                shutil.copy2(source, target)

    def problems(self):
        return sbom.problems(sbom.document(self.root), self.root)

    def test_the_copy_starts_clean(self):
        self.assertEqual(self.problems(), [])

    def test_a_component_dropped_from_the_document_is_named(self):
        bom = sbom.document(self.root)
        bom["components"] = [c for c in bom["components"] if c["name"] not in ("esbuild", "ruff")]
        self.assertEqual(
            sbom.problems(bom, self.root),
            ["npm package missing: node_modules/esbuild", "Python requirement missing: requirements-dev.txt ruff"],
        )

    def test_an_unhashed_requirement_is_named(self):
        path = self.root / "tools/analysis-requirements.txt"
        path.write_text(path.read_text(encoding="utf-8") + "\nextra==1.0\n", encoding="utf-8")
        self.assertEqual(self.problems(), ["Python requirement without a hash: tools/analysis-requirements.txt extra"])

    def test_a_wheel_the_runtime_lock_does_not_allow_is_named(self):
        wheel = next((self.root / "helper/vendor/wheels").glob("usaddress-*.whl"))
        wheel.write_bytes(wheel.read_bytes() + b"changed")
        self.assertEqual(self.problems(), ["vendored wheel is not one the runtime lock allows: " + wheel.name])
        wheel.unlink()
        self.assertEqual(self.problems(), ["runtime requirement has no vendored wheel: usaddress"])

    def test_third_party_code_reached_by_the_helper_or_the_page_is_named(self):
        (self.root / "helper/extra_reach.py").write_text("import requests\nfrom yaml import safe_load\n", encoding="utf-8")
        (self.root / "app/modules/extra_reach.js").write_text(
            'import { x } from "./local.js";\nexport { y } from "lodash";\nconst z = import("left-pad");\nconst text = "from \'not-an-import\'";\n',
            encoding="utf-8",
        )
        self.assertEqual(
            self.problems(),
            [
                "helper imports a module the runtime lock does not cover: requests",
                "helper imports a module the runtime lock does not cover: yaml",
                "browser module imports a package: left-pad",
                "browser module imports a package: lodash",
            ],
        )

    def test_an_unpinned_runtime_version_stops_generation(self):
        workflow = self.root / ".github/workflows/extra.yml"
        workflow.write_text("jobs:\n  x:\n    steps:\n      - with:\n          node-version: '22.0.0'\n", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "node-version is not pinned to exactly one version"):
            sbom.document(self.root)


if __name__ == "__main__":
    unittest.main()
