"""Initial citation-only closure and lifecycle rules, one fact at a time, with the exact refusal wording.

The store-level suites (audit_citation_only_closure.py, audit_due_date_rules_helper.py) publish valid records end to
end. A mutation audit with mutmut showed that they leave most single facts untested: a closure that ignored the draft,
void or superseded flag, a done or withdrawn item, a reinspection link or a missing citation still passed them. Each test
here starts from a valid synthetic record and changes exactly one fact.
"""

import unittest

import citation_disposition as cd
from citation_disposition import CITATION_ONLY

UNAVAILABLE = "Citation-only disposition is available only for an initial inspection issued with its citation"
CHANGED = "Citation-only items retain a blank due date and are never marked corrected or cited again"
LIFECYCLE = "Citation-only records require reviewed lifecycle publication and inspection links"
RESULT = "Citation-only items carry forward without a new observation, deadline or citation"
CARRIED = "A follow-up must retain the original citation-only dispositions"
UNDATED = "A citation without the repair due-date column must contain only undated citation-only items"


def flagged(**extra):
    return {"id": "item_flagged", "dueExempt": CITATION_ONLY, "cite": True, "due": "", **extra}


def ordinary(**extra):
    return {"id": "item_ordinary", "cite": False, "due": "2026-09-01", **extra}


def initial_citation(**changes):
    document = {
        "type": "citation",
        "fromDocId": "notice_1",
        "issuanceGroup": {"noticeId": "notice_1", "citationId": "citation_1"},
        "importInspection": {"type": "initial"},
        "items": [flagged()],
    }
    document.update(changes)
    return document


def initial_snapshot(**changes):
    snapshot = {
        "authoringVersion": 16,
        "type": "notice",
        "issuanceGroup": {"noticeId": "notice_1", "citationId": "citation_1"},
        "importInspection": {"type": "initial"},
        "items": [flagged()],
        "frozen": {},
    }
    snapshot.update(changes)
    return snapshot


def followup_snapshot(**changes):
    snapshot = {"authoringVersion": 16, "type": "reinspectionNotice", "fromDocId": "notice_1", "items": [flagged(cite=False)], "frozen": {}}
    snapshot.update(changes)
    return snapshot


def undated_citation(**changes):
    snapshot = {"frozen": {"omitRepairDueDate": True}, "type": "citation", "importInspection": {"type": "initial"}, "items": [flagged()]}
    snapshot.update(changes)
    return snapshot


PROPERTY_CASE = {"caseType": "property-maintenance"}


class Refusal(unittest.TestCase):
    def assertRefused(self, message, function, *args):
        with self.assertRaises(ValueError) as caught:
            function(*args)
        self.assertEqual(str(caught.exception), message)


class CitationOnlyClosure(Refusal):
    def test_a_live_initial_citation_with_only_cited_undated_items_is_closed(self):
        self.assertTrue(cd.citation_only_closed(initial_citation()))
        self.assertTrue(cd.citation_only_item(flagged()))
        self.assertFalse(cd.citation_only_item(ordinary()))
        self.assertFalse(cd.citation_only_item("item_flagged"))

    def test_every_closure_fact_is_required(self):
        cases = {
            "not a record": None,
            "draft": initial_citation(draft=True),
            "void": initial_citation(void=True),
            "superseded": initial_citation(superseded=True),
            "a notice": initial_citation(type="notice"),
            "from a reinspection": initial_citation(fromReinspId="reinspection_1"),
            "a reinspection import": initial_citation(importInspection={"type": "reinspection"}),
            "an import that is not a record": initial_citation(importInspection="initial"),
            "no import": initial_citation(importInspection=None),
            "a group that is not a record": initial_citation(issuanceGroup="group"),
            "no group notice": initial_citation(issuanceGroup={"citationId": "citation_1"}),
            "no group citation": initial_citation(issuanceGroup={"noticeId": "notice_1"}),
            "from another notice": initial_citation(fromDocId="notice_2"),
            "no items": initial_citation(items=[]),
            "no items field": {k: v for k, v in initial_citation().items() if k != "items"},
            "an uncited item": initial_citation(items=[flagged(cite=False)]),
            "a dated item": initial_citation(items=[flagged(due="2026-09-01")]),
            "an ordinary live item": initial_citation(items=[flagged(), ordinary()]),
            "the only item corrected": initial_citation(items=[flagged(done=True)]),
        }
        for label, document in cases.items():
            with self.subTest(label):
                self.assertFalse(cd.citation_only_closed(document))

    def test_corrected_and_withdrawn_items_leave_the_closure_set(self):
        for label, other in {"corrected": ordinary(done=True), "withdrawn": ordinary(withdrawn=True)}.items():
            with self.subTest(label):
                self.assertTrue(cd.citation_only_closed(initial_citation(items=[flagged(), other])))
                self.assertTrue(cd.citation_only_closure_requested({"items": [flagged(), other]}))

    def test_closure_is_requested_only_when_every_live_item_is_citation_only(self):
        self.assertTrue(cd.citation_only_closure_requested({"items": [flagged()]}))
        for label, snapshot in {
            "no items": {"items": []},
            "no items field": {},
            "an ordinary live item": {"items": [flagged(), ordinary()]},
            "only corrected items": {"items": [flagged(done=True)]},
            "only withdrawn items": {"items": [flagged(withdrawn=True)]},
        }.items():
            with self.subTest(label):
                self.assertFalse(cd.citation_only_closure_requested(snapshot))

    def test_a_followup_comes_from_a_document_without_an_issuance_group_or_preview(self):
        self.assertTrue(cd.citation_only_followup({"fromDocId": "notice_1"}))
        for label, snapshot in {
            "no source": {},
            "an issuance group": {"fromDocId": "notice_1", "issuanceGroup": {"noticeId": "notice_1"}},
            "an initial preview": {"fromDocId": "notice_1", "initialPreview": True},
        }.items():
            with self.subTest(label):
                self.assertFalse(cd.citation_only_followup(snapshot))


class CitationOnlyLifecycle(Refusal):
    def test_issued_documents_and_reinspections_need_a_reviewed_lifecycle(self):
        payload = {"snapshot": {"items": [flagged()]}}
        for kind in ("reinspection.recorded", "notice.issued", "citation.issued", "reinspectionNotice.issued"):
            with self.subTest(kind):
                self.assertRefused(LIFECYCLE, cd.require_citation_only_lifecycle, kind, payload, False)
                self.assertTrue(cd.require_citation_only_lifecycle(kind, dict(payload, lifecycle={"reviewed": True}), False))

    def test_corrections_and_other_events_do_not_need_a_lifecycle(self):
        for kind in ("correction.issued", "note.added", "case.updated"):
            with self.subTest(kind):
                self.assertTrue(cd.require_citation_only_lifecycle(kind, {"snapshot": {"items": [flagged()]}}, False))

    def test_the_requirement_follows_a_record_once_any_item_was_citation_only(self):
        self.assertFalse(cd.require_citation_only_lifecycle("notice.issued", {"snapshot": {"items": [ordinary()]}}, False))
        self.assertFalse(cd.require_citation_only_lifecycle("notice.issued", {}, False))
        self.assertRefused(LIFECYCLE, cd.require_citation_only_lifecycle, "notice.issued", {"snapshot": {"items": [ordinary()]}}, True)
        self.assertTrue(cd.require_citation_only_lifecycle("note.added", {"snapshot": {"items": "not a list"}}, True))

    def test_a_carried_result_records_no_new_observation_deadline_or_citation(self):
        cd.validate_citation_only_result({"carried": True, "oc": "none"})
        for label, result in {
            "not carried": {"carried": False, "oc": "none"},
            "an outcome": {"carried": True, "oc": "corrected"},
            "an observation date": {"carried": True, "oc": "none", "on": "2026-09-01"},
            "a deadline": {"carried": True, "oc": "none", "due": "2026-09-15"},
            "a citation": {"carried": True, "oc": "none", "cite": True},
            "a note": {"carried": True, "oc": "none", "note": "synthetic note"},
        }.items():
            with self.subTest(label):
                self.assertRefused(RESULT, cd.validate_citation_only_result, result)

    def test_a_followup_keeps_each_original_disposition(self):
        cd.validate_carried_citation_only([flagged(), ordinary()], [flagged(), ordinary()])
        self.assertRefused(CARRIED, cd.validate_carried_citation_only, [ordinary()], [flagged()])
        self.assertRefused(CARRIED, cd.validate_carried_citation_only, [flagged()], [ordinary()])


class CitationOnlyAuthoring(Refusal):
    def test_an_initial_notice_issued_with_its_citation_may_flag_items(self):
        cd.validate_citation_only(initial_snapshot(), PROPERTY_CASE)
        cd.validate_citation_only(initial_snapshot(type="citation"), PROPERTY_CASE)
        cd.validate_citation_only(initial_snapshot(items=[flagged(cite=False, withdrawn=True)]), PROPERTY_CASE)
        cd.validate_citation_only(initial_snapshot(items=[ordinary()], authoringVersion=1, type="letter"), {"caseType": "snow-10.28"})

    def test_other_documents_cases_and_versions_cannot_flag_items(self):
        cases = {
            "snow case": (initial_snapshot(), {"caseType": "snow-10.28"}),
            "version 4": (initial_snapshot(authoringVersion=4), PROPERTY_CASE),
            "unversioned": (initial_snapshot(authoringVersion="16"), PROPERTY_CASE),
            "a letter": (initial_snapshot(type="letter"), PROPERTY_CASE),
            "from a reinspection": (initial_snapshot(fromReinspId="reinspection_1"), PROPERTY_CASE),
            "a group that is not a record": (initial_snapshot(issuanceGroup="group"), PROPERTY_CASE),
            "no group notice": (initial_snapshot(issuanceGroup={"citationId": "citation_1"}), PROPERTY_CASE),
            "no group citation": (initial_snapshot(issuanceGroup={"noticeId": "notice_1"}), PROPERTY_CASE),
            "an import that is not a record": (initial_snapshot(importInspection="initial"), PROPERTY_CASE),
            "a reinspection import": (initial_snapshot(importInspection={"type": "reinspection"}), PROPERTY_CASE),
            "a follow-up in version 4": (followup_snapshot(authoringVersion=4), PROPERTY_CASE),
        }
        for label, (snapshot, case) in cases.items():
            with self.subTest(label):
                self.assertRefused(UNAVAILABLE, cd.validate_citation_only, snapshot, case)

    def test_a_followup_carries_flags_without_the_initial_issuance_facts(self):
        cd.validate_citation_only(followup_snapshot(), PROPERTY_CASE)
        cd.validate_citation_only(followup_snapshot(fromReinspId="reinspection_1", importInspection="none"), PROPERTY_CASE)

    def test_flagged_items_stay_undated_uncorrected_and_cited_once(self):
        for label, (snapshot, item) in {
            "initial with a deadline": (initial_snapshot, flagged(due="2026-09-01")),
            "initial corrected": (initial_snapshot, flagged(done=True)),
            "initial with a correction date": (initial_snapshot, flagged(doneOn="2026-09-01")),
            "initial not cited": (initial_snapshot, flagged(cite=False)),
            "follow-up cited again": (followup_snapshot, flagged(cite=True)),
            "follow-up with a deadline": (followup_snapshot, flagged(cite=False, due="2026-09-01")),
            "follow-up corrected": (followup_snapshot, flagged(cite=False, done=True)),
            "follow-up with a correction date": (followup_snapshot, flagged(cite=False, doneOn="2026-09-01")),
        }.items():
            with self.subTest(label):
                self.assertRefused(CHANGED, cd.validate_citation_only, snapshot(items=[item]), PROPERTY_CASE)
        cd.validate_citation_only(followup_snapshot(items=[flagged(cite=False)]), PROPERTY_CASE)

    def test_the_undated_layout_holds_only_undated_citation_only_items(self):
        cd.validate_undated_layout(undated_citation())
        cd.validate_undated_layout(undated_citation(type="notice"))
        cases = {
            "the column kept": undated_citation(frozen={"omitRepairDueDate": False}),
            "a truthy flag": undated_citation(frozen={"omitRepairDueDate": 1}),
            "a reinspection notice": undated_citation(type="reinspectionNotice"),
            "from a reinspection": undated_citation(fromReinspId="reinspection_1"),
            "an import that is not a record": undated_citation(importInspection="initial"),
            "a reinspection import": undated_citation(importInspection={"type": "reinspection"}),
            "no items": undated_citation(items=[]),
            "an ordinary item": undated_citation(items=[flagged(), ordinary(due="")]),
            "a dated item": undated_citation(items=[flagged(due="2026-09-01")]),
            "a corrected item": undated_citation(items=[flagged(done=True)]),
            "a correction date": undated_citation(items=[flagged(doneOn="2026-09-01")]),
        }
        for label, snapshot in cases.items():
            with self.subTest(label):
                self.assertRefused(UNDATED, cd.validate_undated_layout, snapshot)

    def test_authoring_checks_the_undated_layout_when_it_is_frozen(self):
        self.assertRefused(
            UNDATED, cd.validate_citation_only, initial_snapshot(frozen={"omitRepairDueDate": True}, items=[ordinary()]), PROPERTY_CASE
        )
        cd.validate_citation_only(initial_snapshot(frozen={"omitRepairDueDate": True}, type="citation", items=[flagged()]), PROPERTY_CASE)


if __name__ == "__main__":
    unittest.main()
