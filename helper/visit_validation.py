"""Recorded-visit and imported-inspection validation: source documents, release visits, outcomes and one use of each import.

Names that retained tests substitute on case_store are reached through case_store when each check runs (the
delegates below and the `_store().name(...)` calls); case_store re-exports every function defined here.
"""

from citation_disposition import citation_only_closed, citation_only_item, validate_citation_only_result


def _store():
    import case_store

    return case_store


def active_restrictions(*args, **kwargs):
    return _store().active_restrictions(*args, **kwargs)


def calendar_date(*args, **kwargs):
    return _store().calendar_date(*args, **kwargs)


def city_day(*args, **kwargs):
    return _store().city_day(*args, **kwargs)


def continuing_items(*args, **kwargs):
    return _store().continuing_items(*args, **kwargs)


def current_document(*args, **kwargs):
    return _store().current_document(*args, **kwargs)


IMPORT_USED = "This imported inspection has already been used; open the existing case"
# inspectionKind in app_core.js: the imported inspection types. A visit worksheet is opened only from a
# Reinspection or a CA Reinspection; documents may also carry the Initial Inspection they were written from.
IMPORT_TYPES = ("initial", "reinspection", "caReinspection")
VISIT_IMPORT_TYPES = ("reinspection", "caReinspection")


def visit_import_identity(visit):
    """A recorded visit's import key; a legacy visit without one is keyed by its reinspection date and time."""
    return visit.get("importInspection") or dict(type="reinspection", date=visit.get("date"), time=visit.get("time", ""))


def same_import_identity(key, imported):
    """Mirror of sameInspection in case_timeline.js: a missing time on either side matches any time that day."""
    return bool(
        isinstance(key, dict)
        and key
        and key.get("type") == imported.get("type")
        and key.get("date") == imported.get("date")
        and (not key.get("time") or not imported.get("time") or key.get("time") == imported.get("time"))
    )


def _issuance_companion(snap, group, other, other_event):
    return (
        isinstance(group, dict)
        and group.get("id") == other_event
        and group.get("noticeId") == other.get("id") == snap.get("fromDocId")
        and group.get("citationId") == snap.get("id")
        and snap.get("type") == "citation"
        and other.get("type") == "notice"
        and other.get("issuanceGroup") == group
    )


def _refuse_document_import_reuse(snap, imported, documents):
    linked, group = snap.get("fromReinspId"), snap.get("issuanceGroup")
    for other, other_event in documents.values():
        # Only the named companion citation shares its initial notice's exemption. Arbitrary follow-ups
        # may carry copied metadata, but that must never authorize inspection reuse.
        if linked and other.get("fromReinspId") == linked or _issuance_companion(snap, group, other, other_event):
            continue
        if _store().same_import_identity(other.get("importInspection"), imported):
            raise ValueError(IMPORT_USED)


def validate_document_import(event, documents, visits):
    """R59: a new document may not reuse an imported inspection already recorded in this case.

    Refused when any earlier issued document (including corrected or withdrawn ones, whose evidence is
    retained) or any recorded visit in the case carries the same identity. Not refused: a correction
    (it keeps its original's identity); the visit the document is written from and any other document
    written from that same visit (fromReinspId); the companion in the same initial issuance group.
    Drafts are device-only, so the R53 refresh of an unissued draft never reaches this check.
    """
    snap = event["payload"]["snapshot"]
    imported = snap.get("importInspection")
    if event["type"] == "correction.issued" or not imported:
        return
    if not isinstance(imported, dict) or imported.get("type") not in IMPORT_TYPES or not calendar_date(imported.get("date")):
        raise ValueError("Invalid imported inspection identity")
    linked = snap.get("fromReinspId")
    _refuse_document_import_reuse(snap, imported, documents)
    if any(_store().same_import_identity(_store().visit_import_identity(r), imported) for r in visits if not linked or r.get("id") != linked):
        raise ValueError(IMPORT_USED)


def _release_visit_dated(visit, source, at, check_date_window):
    return (
        calendar_date(visit.get("date"))
        and visit["date"] >= source["special"]["effective"]
        and not (check_date_window and visit["date"] > city_day(at).isoformat())
    )


def _release_visit_invalid(record, visit, source, at, check_date_window):
    return (
        not source
        or visit.get("caseId") != record["case"]["id"]
        or not _release_visit_dated(visit, source, at, check_date_window)
        or not visit.get("inspectorId")
        or len(str(visit.get("inspectionReference", "")).strip()) < 10
        or visit.get("results") != {}
    )


def _validate_release_visit(*, record, visit, documents, superseded, voided, visits, at, check_date_window):
    source = next((d for d in active_restrictions(documents, superseded, voided) if d["id"] == visit.get("sourceDocId")), None)
    if _release_visit_invalid(record, visit, source, at, check_date_window):
        raise ValueError("Record the actual verified occupancy-release inspection, not a synthetic violation worksheet")
    if visit.get("scope") != source["special"]["scope"] or visit.get("scope") == "unit" and visit.get("unit") != source["special"].get("unit"):
        raise ValueError("The release inspection must identify the exact restriction scope")
    if any(r.get("id") == visit.get("id") or r.get("inspectionReference") == visit["inspectionReference"] for r in visits):
        raise ValueError("This physical release inspection is already recorded")
    return


def _validated_visit_source(*, visit, documents, superseded, voided, visits):
    source = current_document(documents, superseded, voided)
    if (
        not source
        or source["id"] != visit.get("sourceDocId")
        or source.get("type") == "compliance"
        or citation_only_closed(source)
        or all(i.get("withdrawn") for i in source["items"])
    ):
        raise ValueError("An inspection must use the current open case document")
    if any(r.get("id") == visit.get("id") for r in visits):
        raise ValueError("An inspection identity can only be recorded once")
    return source


def _validate_visit_import(*, visit, visits, documents):
    imported = visit.get("importInspection")
    if imported:
        if not isinstance(imported, dict) or imported.get("type") not in VISIT_IMPORT_TYPES or not calendar_date(imported.get("date")):
            raise ValueError("Invalid imported inspection identity")
        prior = [_store().visit_import_identity(r) for r in visits]
        prior.extend(d[0].get("importInspection") for d in documents.values())
        if any(_store().same_import_identity(key, imported) for key in prior):
            raise ValueError(IMPORT_USED)


def _validate_visit_outcomes(*, record, visit, source, visits):
    date = visit.get("date", "")
    initial = source.get("frozen", {}).get("case", {}).get("date", record["case"].get("date", ""))
    earliest = source.get("inspDate", initial)
    if not calendar_date(date) or date < earliest:
        raise ValueError("The inspection date precedes its source inspection")
    results = visit.get("results", {})
    if set(results) != {i["id"] for i in source["items"]}:
        raise ValueError("An inspection must retain an outcome for every source item")
    for item in continuing_items(source, visits):
        _validate_item_outcome(item, results[item["id"]], initial, date)


def _validate_item_outcome(item, result, initial, date):
    if citation_only_item(item) and not item.get("withdrawn"):
        validate_citation_only_result(result)
    elif item.get("withdrawn"):
        if result.get("oc") != "withdrawn" or not result.get("carried"):
            raise ValueError("A withdrawn item cannot be counted as newly compliant")
    elif item.get("done"):
        if result.get("oc") != "corrected" or result.get("on") != item.get("doneOn") or not result.get("carried"):
            raise ValueError("Prior compliance must carry forward unchanged")
    elif (
        result.get("oc") not in ("corrected", "none", "progress", "noaccess")
        or not calendar_date(result.get("on"))
        or not initial <= result["on"] <= date
    ):
        raise ValueError("An inspection outcome or result date is invalid")


def validate_visit(record, visit, documents, superseded, voided, visits, at=None, check_date_window=True):
    if visit.get("purpose") == "occupancyRelease":
        return _validate_release_visit(
            record=record,
            visit=visit,
            documents=documents,
            superseded=superseded,
            voided=voided,
            visits=visits,
            at=at,
            check_date_window=check_date_window,
        )
    source = _validated_visit_source(visit=visit, documents=documents, superseded=superseded, voided=voided, visits=visits)
    _validate_visit_import(visit=visit, visits=visits, documents=documents)
    _validate_visit_outcomes(record=record, visit=visit, source=source, visits=visits)
    # A new visit is an observation already made: it cannot fall after the day it is recorded (historical events keep
    # the evidence they were saved with).
    if check_date_window and calendar_date(visit.get("date")) and visit["date"] > city_day(at).isoformat():
        raise ValueError("The inspection date cannot be after the day it is recorded")
