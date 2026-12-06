"""Public boundary behavior missing from the initial generated-mutation baseline; production rules unchanged."""

import copy
import unittest

import case_store
import snow_rules
from audit_workflow import initial


class SeasonalLetterBounds(unittest.TestCase):
    def test_site_cells_accept_the_limit_and_refuse_one_character_more(self):
        letter = snow_rules.read_letter()
        letter["sites"] = [["W" * 500, "E" * 500]]
        self.assertIs(snow_rules.validate_letter(letter), letter)
        for column in (0, 1):
            too_long = copy.deepcopy(letter)
            too_long["sites"][0][column] += "x"
            with self.subTest(column=column), self.assertRaises(ValueError) as refused:
                snow_rules.validate_letter(too_long)
            self.assertEqual(str(refused.exception), "Sand sites need a West Side and East Side column")

    def test_site_count_and_contact_limits_are_enforced(self):
        letter = snow_rules.read_letter()
        letter["sites"] = [["West", "East"] for _ in range(30)]
        letter["westPhone"] = "W" * 2000
        self.assertIs(snow_rules.validate_letter(letter), letter)
        extra = copy.deepcopy(letter)
        extra["sites"].append(["West", "East"])
        with self.assertRaises(ValueError) as refused:
            snow_rules.validate_letter(extra)
        self.assertEqual(str(refused.exception), "Sand sites need a West Side and East Side column")
        for contact in ("closing", "westPhone", "eastPhone"):
            extra = copy.deepcopy(letter)
            extra[contact] = "x" * 2001
            with self.subTest(contact=contact), self.assertRaises(ValueError) as refused:
                snow_rules.validate_letter(extra)
            self.assertEqual(str(refused.exception), "Enter the seasonal contact information")


class RecordExplanationBounds(unittest.TestCase):
    def record(self, kind, text):
        record = initial()
        record["events"].append(
            {
                "id": "explanation_1",
                "type": kind,
                "by": "inspector_1",
                "at": "2026-08-02T15:00:00Z",
                "payload": {"docId": "notice_1", "text" if kind == "document.annotated" else "reference": text},
            }
        )
        return record

    def test_real_history_accepts_ten_characters_and_refuses_short_or_padded_explanations(self):
        for kind in ("document.annotated", "document.reconciled"):
            case_store.validate_history(self.record(kind, "0123456789"))
            for text in ("012345678", " 012345678 "):
                with self.subTest(kind=kind, text=text), self.assertRaises(ValueError) as refused:
                    case_store.validate_history(self.record(kind, text))
                self.assertEqual(str(refused.exception), "Record actions need a document, identified inspector and specific explanation")

    def test_specific_explanation_does_not_replace_the_required_document_or_recorder(self):
        for kind in ("document.annotated", "document.reconciled"):
            for field in ("docId", "by"):
                record = self.record(kind, "Specific synthetic evidence")
                if field == "by":
                    record["events"][-1]["by"] = ""
                else:
                    record["events"][-1]["payload"]["docId"] = "missing"
                with self.subTest(kind=kind, field=field), self.assertRaises(ValueError) as refused:
                    case_store.validate_history(record)
                self.assertEqual(str(refused.exception), "Record actions need a document, identified inspector and specific explanation")


if __name__ == "__main__":
    unittest.main()
