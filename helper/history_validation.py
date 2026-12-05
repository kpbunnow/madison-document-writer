"""History replay validation: corrections, voids, service, visits and issued documents, checked in recorded order.

Names that retained tests substitute on case_store are reached through case_store when each check runs (the
delegates below and the `_store().name(...)` calls); case_store re-exports every function defined here.
"""

from citation_disposition import require_citation_only_lifecycle
from special_documents import SPECIAL_TYPES, validate_best_interest_correction
from correction_history import (  # noqa: F401 - callers and tests use these names here
    _validate_correction_target,
    _validate_scoped_correction,
    _validate_correction_items,
    _validate_reinspection_notice_correction,
    _validate_correction_review,
    _apply_visit_correction,
    _validate_history_correction,
)
import citation_pricing


def _store():
    import case_store

    return case_store


def calendar_date(*args, **kwargs):
    return _store().calendar_date(*args, **kwargs)


def city_day(*args, **kwargs):
    return _store().city_day(*args, **kwargs)


def event_order(*args, **kwargs):
    return _store().event_order(*args, **kwargs)


def parse_instant(*args, **kwargs):
    return _store().parse_instant(*args, **kwargs)


def record_event(*args, **kwargs):
    return _store().record_event(*args, **kwargs)


def validate_authoring(*args, **kwargs):
    return _store().validate_authoring(*args, **kwargs)


def validate_document_import(*args, **kwargs):
    return _store().validate_document_import(*args, **kwargs)


def validate_issuance_groups(*args, **kwargs):
    return _store().validate_issuance_groups(*args, **kwargs)


def validate_publication(*args, **kwargs):
    return _store().validate_publication(*args, **kwargs)


def validate_special_fields(*args, **kwargs):
    return _store().validate_special_fields(*args, **kwargs)


def validate_visit(*args, **kwargs):
    return _store().validate_visit(*args, **kwargs)


def _validate_history_snapshot(*, payload, event, historical_ids):
    snap = payload.get("snapshot")
    if not isinstance(snap, dict) or not snap.get("id") or (not isinstance(snap.get("items"), list)):
        raise ValueError("An issued document is missing its snapshot or item list")
    check_window = event["id"] not in historical_ids
    if check_window and snap.get("type") == "citation" and any((c.get("mandatoryAppearance") for c in snap.get("cits", {}).values())):
        raise ValueError(
            "Mandatory-appearance citations need division-approved defendant instructions. Your draft is retained; ask the division to approve the wording before issuance."
        )
    try:
        parse_instant(event.get("at"))
    except ValueError:
        if event["id"] not in historical_ids:
            raise
        check_window = False
    return (snap, check_window)


def _validate_history_special(*, snap, kind, payload, event, check_window, historical_ids, documents):
    if snap.get("authoringVersion", 0) < 4 or (kind != "correction.issued" and payload.get("lifecycle") != 1):
        raise ValueError("R26 actions require current authoring and atomic lifecycle validation")
    validate_special_fields(snap, event.get("at"), check_window)
    if kind == "correction.issued" and event["id"] not in historical_ids:
        validate_best_interest_correction(snap, documents.get(payload.get("replaces"), (None,))[0])


def _validate_snow_record(snap, record, snow_rules):
    """A snow item, snow document or snow case must be snow throughout, with cover wording from its frozen letter."""
    snow_item = any((citation_pricing.item_key(item) == snow_rules.ITEM_KEY for item in snap.get("items", [])))
    if not (snow_item or snow_rules.is_snow(snap) or record["case"].get("caseType") == snow_rules.TYPE):
        return
    if (
        snap.get("caseType") != snow_rules.TYPE
        or snap.get("frozen", {}).get("case", {}).get("caseType") != snow_rules.TYPE
        or record["case"].get("caseType") != snow_rules.TYPE
    ):
        raise ValueError(snow_rules.MIXED_MESSAGE)
    snow_rules.validate_snapshot(snap, require_letter=True)
    if snap.get("frozen", {}).get("body") != snow_rules.cover_html(snap, snap["frozen"]["snowLetter"]):
        raise ValueError("Snow cover wording and amounts must match its frozen seasonal content")


def _validate_history_snow_and_overrides(*, snap, record, kind, override_folder):
    import snow_rules

    _validate_snow_record(snap, record, snow_rules)
    if snow_rules.is_snow(snap) and kind != "correction.issued":
        current_letter = snow_rules.read_letter(override_folder)
        snow_rules.validate_letter(current_letter)
        if snap.get("frozen", {}).get("snowLetter") != current_letter:
            raise ValueError("Seasonal snow-letter content changed; refresh and review it before issuance")
        if snap.get("frozen", {}).get("body") != snow_rules.cover_html(snap, current_letter):
            raise ValueError("Snow cover wording and amounts must match the recorded pricing date and seasonal content")
    import admin_rules

    for citation in snap.get("cits", {}).values():
        if citation.get("overrideBasis"):
            admin_rules.verify_override(override_folder, snap, citation)


def _validate_history_pricing(*, cross_case_history, documents, snap, original, superseded, voided, payload, record):
    prior = list(cross_case_history) + [
        {"case": d.get("frozen", {}).get("case", record["case"]), "document": d}
        for did, (d, _) in documents.items()
        if did not in superseded and did not in voided and (did != payload.get("replaces")) and (d.get("type") == "citation")
    ]
    citation_pricing.validate_pricing(snap, prior, original)


def _validate_history_authoring(
    *, snap, kind, documents, payload, check_window, record, override_folder, event, cross_case_history, superseded, voided
):
    if snap.get("authoringVersion", 0) >= 4:
        original = documents.get(payload.get("replaces"), (None,))[0] if kind == "correction.issued" else None
        if check_window and snap.get("authoringVersion", 0) >= 9:
            _validate_history_snow_and_overrides(snap=snap, record=record, kind=kind, override_folder=override_folder)
        validate_authoring(snap, event.get("at"), check_window, original)
        if check_window and snap.get("authoringVersion", 0) >= 6 and (snap.get("type") == "citation"):
            _validate_history_pricing(
                cross_case_history=cross_case_history,
                documents=documents,
                snap=snap,
                original=original,
                superseded=superseded,
                voided=voided,
                payload=payload,
                record=record,
            )


def _validate_history_publication(*, record, event, documents, superseded, voided, visits, check_window, historical_ids):
    validate_publication(record, event, documents, superseded, voided, visits, check_window)
    if event["id"] not in historical_ids:
        validate_document_import(event, documents, visits)


def _validate_history_issued(
    *, payload, event, historical_ids, kind, documents, record, override_folder, cross_case_history, superseded, voided, visits
):
    snap, check_window = _validate_history_snapshot(payload=payload, event=event, historical_ids=historical_ids)
    if snap.get("type") in SPECIAL_TYPES:
        _validate_history_special(
            snap=snap, kind=kind, payload=payload, event=event, check_window=check_window, historical_ids=historical_ids, documents=documents
        )
    _validate_history_authoring(
        snap=snap,
        kind=kind,
        documents=documents,
        payload=payload,
        check_window=check_window,
        record=record,
        override_folder=override_folder,
        event=event,
        cross_case_history=cross_case_history,
        superseded=superseded,
        voided=voided,
    )
    if snap["id"] in documents:
        raise ValueError("Two issued records share a document identity")
    if payload.get("lifecycle"):
        _validate_history_publication(
            record=record,
            event=event,
            documents=documents,
            superseded=superseded,
            voided=voided,
            visits=visits,
            check_window=check_window,
            historical_ids=historical_ids,
        )
    if kind == "correction.issued":
        _validate_history_correction(
            payload=payload, documents=documents, superseded=superseded, visits=visits, snap=snap, record=record, event=event
        )
    documents[snap["id"]] = (snap, event["id"])


def _validate_history_visit(*, payload, record, documents, superseded, voided, visits, event, historical_ids):
    if payload.get("lifecycle"):
        validate_visit(
            record, payload.get("reinspection", {}), documents, superseded, voided, visits, event.get("at"), event["id"] not in historical_ids
        )
    visits.append(dict(payload.get("reinspection", {}), _eventId=event["id"]))


def _validate_withdrawal(*, target, payload, documents, voided, superseded, visits, event):
    """A withdrawal names the current head document, nothing later depends on it, and it has a reason and inspector."""
    if target not in documents or target in voided or target in superseded:
        raise ValueError("Only a current issued document can be withdrawn")
    active_versions = [d for d in documents if d not in superseded]
    if active_versions[-1] != target or any((r.get("sourceDocId") == target for r in visits)):
        raise ValueError("Later work depends on this document; add a record note instead")
    if len(str(payload.get("reason", "")).strip()) < 10 or not event.get("by"):
        raise ValueError("Withdrawal needs a reason and identified inspector")


def _validate_history_void(*, payload, documents, voided, superseded, visits, event):
    target = payload.get("docId")
    if "expectedHead" in payload:
        _validate_withdrawal(target=target, payload=payload, documents=documents, voided=voided, superseded=superseded, visits=visits, event=event)
    if documents.get(target, ({},))[0].get("type") in SPECIAL_TYPES and len(str(payload.get("externalReference", "")).strip()) < 10:
        raise ValueError("Withdrawal of a scoped order requires reviewed division instructions / reference")
    voided.add(target)


def _service_evidence(payload, pair, event):
    """An actual service or publication, dated between mailing and recording, with a specific reference."""
    return not (
        payload.get("method") not in ("service", "publication")
        or not calendar_date(payload.get("date"))
        or (not pair[0]["mailed"] <= payload["date"] <= city_day(event["at"]).isoformat())
        or (len(str(payload.get("reference", "")).strip()) < 10)
    )


def _earlier_service(payload, events, event):
    return any(
        e["id"] == payload["replacesService"] and e["type"] == "document.served" and (e["payload"].get("docId") == payload["docId"])
        for e in events[: events.index(event)]
    )


def _validate_history_service(*, documents, payload, superseded, voided, event, events):
    pair = documents.get(payload.get("docId"))
    if not pair or pair[0].get("type") != "nonSummaryAbatement" or payload.get("docId") in superseded | voided or (not event.get("by")):
        raise ValueError("Service evidence needs an effective non-summary order and identified recorder")
    if not _service_evidence(payload, pair, event):
        raise ValueError("Record actual service/publication date and supporting evidence; planned service is not completed")
    if payload.get("replacesService") and not _earlier_service(payload, events, event):
        raise ValueError("A service correction must identify its earlier evidence record")
    if payload.get("courtRestriction") and len(str(payload.get("courtReference", "")).strip()) < 10:
        raise ValueError("Record the court restriction reference separately")


def _validate_history_annotation(*, kind, payload, documents, event):
    field = "text" if kind == "document.annotated" else "reference"
    if payload.get("docId") not in documents or len(str(payload.get(field, "")).strip()) < 10 or (not event.get("by")):
        raise ValueError("Record actions need a document, identified inspector and specific explanation")


def _validate_history_event(
    *, kind, payload, event, historical_ids, documents, record, override_folder, cross_case_history, superseded, voided, visits, events
):
    if kind.endswith(".issued"):
        _validate_history_issued(
            payload=payload,
            event=event,
            historical_ids=historical_ids,
            kind=kind,
            documents=documents,
            record=record,
            override_folder=override_folder,
            cross_case_history=cross_case_history,
            superseded=superseded,
            voided=voided,
            visits=visits,
        )
    elif kind == "reinspection.recorded":
        _validate_history_visit(
            payload=payload,
            record=record,
            documents=documents,
            superseded=superseded,
            voided=voided,
            visits=visits,
            event=event,
            historical_ids=historical_ids,
        )
    elif kind == "document.voided":
        _validate_history_void(payload=payload, documents=documents, voided=voided, superseded=superseded, visits=visits, event=event)
    elif kind == "document.served":
        _validate_history_service(documents=documents, payload=payload, superseded=superseded, voided=voided, event=event, events=events)
    elif kind in ("document.annotated", "document.reconciled"):
        _validate_history_annotation(kind=kind, payload=payload, documents=documents, event=event)


def validate_history(record, historical_ids=frozenset(), cross_case_history=(), override_folder=None):
    """Protect links and identity even on import, migration, and an empty share."""
    documents, superseded, voided, visits = ({}, set(), set(), [])
    head = set()
    citation_only_seen = False
    validate_issuance_groups(record)
    events = sorted(record.get("events", []), key=event_order)
    for event in events:
        payload = event.get("payload", {})
        kind = event["type"]
        citation_only_seen = require_citation_only_lifecycle(kind, payload, citation_only_seen)
        if payload.get("lifecycle") and (not isinstance(payload.get("expectedHead"), list) or set(payload["expectedHead"]) != head):
            raise ValueError("This action does not include the complete reviewed case history")
        if record_event(event):
            head.add(event["id"])
        _validate_history_event(
            kind=kind,
            payload=payload,
            event=event,
            historical_ids=historical_ids,
            documents=documents,
            record=record,
            override_folder=override_folder,
            cross_case_history=cross_case_history,
            superseded=superseded,
            voided=voided,
            visits=visits,
            events=events,
        )
