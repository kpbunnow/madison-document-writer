"""Correction checks for history replay: the corrected document's target, scoped and item changes, Reinspection Notice limits, the review record, and visit corrections. Read-only.

Names that tests substitute on history_validation are read through history_validation when each operation runs (the delegates
below and the `_history_validation().name` reads); history_validation re-exports every name defined here.
"""

from citation_disposition import citation_only_item
from special_documents import SPECIAL_TYPES
import copy


def _history_validation():
    import history_validation

    return history_validation


def calendar_date(*args, **kwargs):
    return _history_validation().calendar_date(*args, **kwargs)


def _validate_correction_target(*, payload, documents, superseded, visits):
    target = payload.get("replaces")
    old = documents.get(target)
    if not old or old[1] != payload.get("baseEventId") or target in superseded:
        raise ValueError("The correction target has changed or was already replaced")
    active_versions = [d for d in documents if d not in superseded]
    if not active_versions or active_versions[-1] != target or any((r.get("sourceDocId") == target for r in visits)):
        raise ValueError("Later work depends on this document. Correct the latest document or add a record note")
    original = old[0]
    return (target, original)


def _validate_scoped_correction(*, original, snap):
    if original.get("type") in SPECIAL_TYPES:
        if len(str(snap.get("revision", {}).get("externalReference", "")).strip()) < 10:
            raise ValueError("Scoped corrections require a reviewed division amendment reference")
        for key in ("mode", "releases", "scope", "unit", "effective", "affected", "deadlineMode", "reviewDate", "expiryDate"):
            if snap.get("special", {}).get(key) != original.get("special", {}).get(key):
                raise ValueError("Use a newly reviewed action to change restriction, release, scope or conditional extension facts")


def _followup_type_change_allowed(original, snap):
    return (
        original.get("fromReinspId")
        and original.get("type") != "citation"
        and (original.get("type") not in SPECIAL_TYPES)
        and (snap.get("type") in ("extension", "referral", "referralUpdate", "compliance"))
    )


def _item_identities(document):
    return [(i.get("id"), i.get("no")) for i in document["items"]]


def _citation_numbers_changed(original, snap):
    return any(
        snap.get("cits", {}).get(i["id"], {}).get("num") != original.get("cits", {}).get(i["id"], {}).get("num")
        for i in original["items"]
        if i.get("cite")
    )


def _validate_correction_items(*, original, snap, same_type, record):
    if not (same_type or _followup_type_change_allowed(original, snap)) or _item_identities(snap) != _item_identities(original):
        raise ValueError("A correction cannot change document type, item identity, order or numbering")
    if snap.get("frozen", {}).get("case", {}).get("number") != original.get("frozen", {}).get("case", {}).get("number", record["case"]["number"]):
        raise ValueError("A correction cannot change case number")
    if any(citation_only_item(old) != citation_only_item(new) for old, new in zip(original["items"], snap["items"])):
        raise ValueError("A citation-only correction must retain its closure disposition")
    if snap.get("frozen", {}).get("omitRepairDueDate") != original.get("frozen", {}).get("omitRepairDueDate"):
        raise ValueError("A correction must retain its source repair due-date column layout")
    if original.get("type") == "citation" and _citation_numbers_changed(original, snap):
        raise ValueError("A citation correction must retain its original citation numbers")


def _validate_reinspection_notice_correction(*, original, snap):
    """A corrected Reinspection Notice still reports the due dates as assigned, as its first issue did."""
    if original.get("type") == "reinspectionNotice" and snap.get("type") == "reinspectionNotice":
        if any(not i.get("withdrawn") and (i.get("due") or "") != (o.get("due") or "") for i, o in zip(snap["items"], original["items"])):
            raise ValueError("A Reinspection Notice keeps every due date as assigned")


def _validate_correction_review(*, snap, target, original, payload, event):
    revision = snap.get("revision", {})
    if (
        revision.get("targetId") != target
        or revision.get("rootId") != original.get("revision", {}).get("rootId", target)
        or revision.get("number") != original.get("revision", {}).get("number", 0) + 1
    ):
        raise ValueError("Invalid correction revision chain")
    if len(str(payload.get("reason", "")).strip()) < 10 or not payload.get("changes") or (not payload.get("reviewedAt")) or (not event.get("by")):
        raise ValueError("A correction needs a reason, change review and identified inspector")
    if snap.get("type") in ("citation", "referral", "referralUpdate") and len(str(revision.get("externalReference", "")).strip()) < 10:
        raise ValueError("Record the court or attorney amendment instructions or reference")
    if any((i.get("withdrawn") and len(str(i.get("withdrawalReason", "")).strip()) < 10 for i in snap["items"])):
        raise ValueError("A withdrawn item needs a specific reason")


def _unchangeable_result(visit, key, result):
    return (
        key not in visit.get("results", {})
        or visit["results"][key].get("carried")
        or result.get("oc") not in ("none", "corrected", "progress", "noaccess")
    )


def _result_outside_visit(result, visit_date, initial):
    on = result.get("on") or visit_date
    return not result.get("carried") and (not calendar_date(on) or not initial <= on <= visit_date)


def _linked_visit(visits, patch, original):
    visit = next((r for r in visits if r.get("id") == patch.get("id")), None)
    if not visit or patch.get("id") != original.get("fromReinspId") or patch.get("baseEventId") != visit.get("_eventId"):
        raise ValueError("The visit correction is not linked to the original recorded visit")
    return visit


def _apply_visit_correction(*, visits, patch, original, snap):
    visit = _linked_visit(visits, patch, original)
    if any(_unchangeable_result(visit, key, result) for key, result in patch.get("results", {}).items()):
        raise ValueError("The visit correction cannot change a carried or unrelated observation")
    amended = copy.deepcopy(visit)
    amended.update({k: patch[k] for k in ("date", "time") if k in patch})
    amended["results"].update(patch.get("results", {}))
    initial = snap.get("frozen", {}).get("case", {}).get("date", "")
    if not calendar_date(amended.get("date")) or any(_result_outside_visit(r, amended["date"], initial) for r in amended["results"].values()):
        raise ValueError("The amended result dates must fall within their inspection")
    visit.update(amended)


def _validate_history_correction(*, payload, documents, superseded, visits, snap, record, event):
    target, original = _validate_correction_target(payload=payload, documents=documents, superseded=superseded, visits=visits)
    same_type = snap.get("type") == original.get("type")
    _validate_scoped_correction(original=original, snap=snap)
    _validate_correction_items(original=original, snap=snap, same_type=same_type, record=record)
    _validate_reinspection_notice_correction(original=original, snap=snap)
    _validate_correction_review(snap=snap, target=target, original=original, payload=payload, event=event)
    patch = payload.get("visitCorrection")
    if patch:
        _apply_visit_correction(visits=visits, patch=patch, original=original, snap=snap)
    superseded.add(target)
