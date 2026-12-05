"""The helper never stores a case file the browser refuses to open, and refuses odd request shapes by name.

A save goes through the helper's full validation and is written to the shared folder; every browser then opens it
through caseFileFault (app/modules/case_file_rules.js). Anything the helper accepts must pass that check, or the
shared case can no longer be opened anywhere. Wrong-typed fields must be refused with the program's own message,
not fail inside a later validator as a generic "could not confirm"."""

import copy
import json
import random
import subprocess
import tempfile
import unittest
from pathlib import Path

import case_store
from audit_r28_helper import initial, pair

ROOT = Path(__file__).resolve().parents[2]
VALUES = [None, "", " ", 0, -1, 1.5, True, False, [], {}, "x" * 5000, "../../etc", "a b", "2026-13-45", "\u0000", ["x"], {"x": 1}, "SYNTH"]


def browser_faults(files):
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "files.json"
        path.write_text(json.dumps(files), encoding="utf-8")
        run = subprocess.run(
            ["node", "tests/fixtures/case_file_fault.cjs", str(path)], cwd=ROOT, capture_output=True, text=True, check=True, timeout=120
        )
    return json.loads(run.stdout)


def bases():
    value, other = pair(), initial()
    value["schema"] = other["schema"] = 5
    return [value, other]


def name_of(record):
    return "101 TEST - " + record["case"]["number"] + ".json"


def save(record):
    """(stored file or None, error or None) for one save into an empty shared folder."""
    with tempfile.TemporaryDirectory() as folder:
        name = "101 TEST - X.json"
        case = record.get("case")
        if isinstance(case, dict) and isinstance(case.get("number"), str) and case["number"].replace("-", "").isalnum():
            name = name_of(record)
        try:
            case_store.save_case(Path(folder), name, record)
        except Exception as error:  # the test classifies every exception type below
            return None, error
        stored = list(Path(folder).glob("*.json"))
        return json.loads(stored[0].read_text(encoding="utf-8")), None


def issued(record):
    return record["events"][0]["payload"]["snapshot"]


class CaseShapeParity(unittest.TestCase):
    def test_a_valid_case_saves_and_the_browser_opens_it(self):
        files = []
        for value in bases():
            stored, error = save(copy.deepcopy(value))
            self.assertIsNone(error)
            files.append(stored)
        self.assertEqual(browser_faults(files), ["", ""])

    def test_issued_items_and_identifiers_the_browser_refuses_are_refused(self):
        def item(change):
            def apply(record):
                change(issued(record)["items"][0])

            return apply

        cases = {
            "empty item id": item(lambda i: i.update(id="")),
            "item id false": item(lambda i: i.update(id=False)),
            "item id with a space": item(lambda i: i.update(id="a b")),
            "ordinance list missing": item(lambda i: i.pop("sections")),
            "ordinance list null": item(lambda i: i.update(sections=None)),
            "ordinance list text": item(lambda i: i.update(sections="27.05")),
            "ordinance not text": item(lambda i: i.update(sections=[-1])),
            "ordinance nested list": item(lambda i: i.update(sections=[["x"]])),
            "frozen case id": lambda r: issued(r).setdefault("frozen", {}).setdefault("case", {}).update(id="../../etc"),
            "source document id": lambda r: r["events"][0]["payload"].update(fromDocId="a b"),
            "snapshot without identity": lambda r: issued(r).update(id=""),
            "frozen null on an issued document": lambda r: issued(r).update(frozen=None),
        }
        for label, change in cases.items():
            with self.subTest(label):
                record = bases()[0]
                change(record)
                stored, error = save(record)
                self.assertIsNone(stored, "the helper stored a file the browser refuses")
                self.assertIsInstance(error, ValueError)
                self.assertTrue(
                    str(error).startswith(("A document in this case has a damaged structure", "This case carries an identifier")), str(error)
                )

    def test_wrong_typed_fields_are_refused_by_name(self):
        cases = {
            "event id list": lambda r: r["events"][0].update(id=["x"]),
            "snapshot id object": lambda r: issued(r).update(id={"x": 1}),
            "authoring version text": lambda r: issued(r).update(authoringVersion="16"),
            "authoring version null": lambda r: issued(r).update(authoringVersion=None),
            "authoring version true": lambda r: issued(r).update(authoringVersion=True),
            "inspection date list": lambda r: issued(r).update(inspDate=["2026-08-01"]),
            "item id list": lambda r: issued(r)["items"][0].update(id=["x"]),
            "source item object": lambda r: r["events"][1]["payload"]["snapshot"]["items"][0].update(srcItemId={"x": 1}),
            "citation number null": lambda r: r["events"][1]["payload"]["snapshot"]["cits"]["charged_item"].update(num=None),
            "citation number number": lambda r: r["events"][1]["payload"]["snapshot"]["cits"]["charged_item"].update(num=7),
            "citation map null": lambda r: issued(r).update(cits=None),
            "expected head of lists": lambda r: r["events"][0]["payload"].update(expectedHead=[["x"]]),
            "issuance group number": lambda r: issued(r)["issuanceGroup"].update(citationId=7),
        }
        for label, change in cases.items():
            with self.subTest(label):
                record = bases()[0]
                change(record)
                stored, error = save(record)
                self.assertIsNone(stored)
                self.assertIs(type(error), ValueError, repr(error))

    def test_random_single_field_damage_round_trips(self):
        rng = random.Random(20261205)
        stored_files, unnamed = [], []

        def paths(node, prefix=()):
            yield prefix
            children = node.items() if isinstance(node, dict) else enumerate(node) if isinstance(node, list) else ()
            for key, child in children:
                if not (prefix == () and key == "integrity"):
                    yield from paths(child, prefix + (key,))

        for _ in range(400):
            record = copy.deepcopy(rng.choice(bases()))
            path = rng.choice([p for p in paths(record) if p])
            parent = record
            for key in path[:-1]:
                parent = parent[key]
            if rng.random() < 0.25 and isinstance(parent, dict):
                del parent[path[-1]]
            else:
                parent[path[-1]] = copy.deepcopy(rng.choice(VALUES))
            stored, error = save(record)
            if stored is not None:
                stored_files.append(stored)
            elif type(error) is not ValueError:
                unnamed.append((path, repr(error)[:160]))
        self.assertEqual(unnamed, [], "refusals must carry the program's own message")
        self.assertGreater(len(stored_files), 50)
        faults = browser_faults(stored_files)
        self.assertEqual([f for f in faults if f], [], "every stored file must open in the browser")


if __name__ == "__main__":
    unittest.main()
