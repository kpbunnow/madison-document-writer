"""Special documents: Summary and Non-summary Abatement, No Occupancy, and the Best Interest and Vacancy Extensions.

Field rules (validate_special_fields) and publication rules (validate_special_publication) for these families, read-only
over the supplied snapshot and history. case_store keeps locking, history replay, atomic publication and integrity and
re-exports these names for its callers and retained references.

Calendar and record lookups are case_store's: retained differential tests substitute calendar_date, city_day,
current_document, continuing_items and active_restrictions there, so the delegates below (and the one active_restrictions
call inside a release check) read them from case_store when each check runs.
"""

from citation_disposition import validate_carried_citation_only
from special_fields import (  # noqa: F401 - callers and tests use these names here
    _validate_reviewed_scope,
    _validate_simple_scope,
    _validate_release_facts,
    _validate_restriction_facts,
    _validate_best_interest_dates,
    _validate_vacancy_dates,
    _validate_reviewed_best_interest,
    _validate_reviewed_vacancy,
    _validate_selected_item_dates,
    _validate_all_item_facts,
    _validate_selected_item_facts,
    _validate_occupancy_facts,
    _validate_nuisance_facts,
    _validate_special_scope,
    _validate_special_family,
    validate_special_fields,
)

SPECIAL_TYPES = ("summaryAbatement", "nonSummaryAbatement", "noOccupancy", "bestInterestExtension", "vacancyExtension")
SUPPLEMENTAL_TYPES = ("summaryAbatement", "nonSummaryAbatement", "noOccupancy")


def _store():
    import case_store

    return case_store


def calendar_date(value):
    return _store().calendar_date(value)


def city_day(at=None):
    return _store().city_day(at)


def current_document(documents, superseded, voided):
    return _store().current_document(documents, superseded, voided)


def continuing_items(source, visits):
    return _store().continuing_items(source, visits)


def active_restrictions(documents, superseded, voided):
    live = [d[0] for key, d in documents.items() if key not in superseded and key not in voided and d[0].get("type") == "noOccupancy"]
    released = {d.get("special", {}).get("releases") for d in live if d.get("special", {}).get("mode") == "release"}
    return [d for d in live if d.get("special", {}).get("mode") != "release" and d["id"] not in released]


def extension_format(snap, kind=None):
    """The rule set an extension's authoring version selects: R61 simplified Best Interest (15) and the R62
    all-item Best Interest and Vacancy formats (16) drop rules the earlier formats require."""
    version, kind = snap.get("authoringVersion", 0), kind or snap.get("type")
    if kind == "bestInterestExtension":
        return "all-items" if version >= 16 else "simplified" if version >= 15 else "reviewed"
    if kind == "vacancyExtension":
        return "all-items" if version >= 16 else "reviewed"
    return ""


def validate_best_interest_correction(snap, replaced):
    """A Best Interest or Vacancy Extension correction keeps its original's format (R61 authoring 15, R62 authoring
    16), so it can neither drop rules its original required nor return to them."""
    if snap.get("type") not in ("bestInterestExtension", "vacancyExtension") or not replaced:
        return
    if extension_format(snap) != extension_format(replaced, snap["type"]):
        label = "Best Interest" if snap["type"] == "bestInterestExtension" else "Vacancy"
        raise ValueError("A " + label + " Extension correction must keep its original's format")


def _special_publication_source(*, snap, documents, superseded, voided, kind, rid):
    pair = documents.get(snap.get("fromDocId"))
    source = pair[0] if pair and snap.get("fromDocId") not in superseded | voided else None
    if not source:
        raise ValueError("The scoped action needs an effective factual source")
    current = current_document(documents, superseded, voided)
    if current and source["id"] != current["id"] and not (kind in SUPPLEMENTAL_TYPES and rid and current.get("fromReinspId") == rid):
        raise ValueError("The source changed; review the current case")
    if [(i.get("srcItemId"), str(i.get("no"))) for i in snap["items"]] != [(i.get("id"), str(i.get("no"))) for i in source["items"]]:
        raise ValueError("Scoped actions retain all item identities, numbers and order")
    validate_carried_citation_only(snap["items"], source["items"])
    return source


def _visit_mismatch(visit, source, snap):
    return (
        not visit
        or visit.get("sourceDocId") != source["id"]
        or snap.get("inspDate") != visit.get("date")
        or snap.get("inspTime", "") != visit.get("time", "")
    )


def _conflicting_action(d, kind):
    return d.get("type") == kind or kind not in SUPPLEMENTAL_TYPES and d.get("type") not in SUPPLEMENTAL_TYPES


def _outcome_mismatch(item, res, visit_date):
    return bool(item.get("done")) != (res.get("oc") == "corrected") or item.get("done") and item.get("doneOn") != (res.get("on") or visit_date)


def _special_publication_visit(*, snap, source, visits, live, kind, rid):
    visit = next((r for r in visits if r.get("id") == rid), None)
    if _visit_mismatch(visit, source, snap):
        raise ValueError("The action must match its one verified inspection")
    if any(_conflicting_action(d, kind) for d in live if d.get("fromReinspId") == rid):
        raise ValueError("This inspection already has that action or a conflicting primary follow-up")
    for i in snap["items"]:
        if _outcome_mismatch(i, visit.get("results", {}).get(i["srcItemId"], {}), visit["date"]):
            raise ValueError("Action outcomes must match the inspection")


def _factual_visit_mismatch(snap, source, factual):
    if factual:
        return (
            factual.get("sourceDocId") != source["id"]
            or snap.get("inspDate") != factual.get("date")
            or snap.get("inspTime", "") != factual.get("time", "")
            or snap.get("inspectorId") != factual.get("inspectorId")
        )
    return snap.get("factualVisitId") or snap.get("inspDate") != (source.get("inspDate") or source.get("frozen", {}).get("case", {}).get("date"))


def _compliance_changed(item, prior):
    return bool(item.get("done")) != bool(prior.get("done")) or prior.get("done") and item.get("doneOn") != prior.get("doneOn")


def _special_publication_administration(*, snap, source, visits):
    factual = next((r for r in visits if r.get("id") == snap.get("factualVisitId")), None)
    if not snap.get("administrativeAction") or _factual_visit_mismatch(snap, source, factual):
        raise ValueError("Administrative letters must cite the actual existing inspection")
    for item, prior in zip(snap["items"], continuing_items(source, visits)):
        if _compliance_changed(item, prior):
            raise ValueError("Administrative actions must preserve recorded compliance")


def _special_publication_retained_items(*, snap, source, kind, s):
    for i, previous in zip(snap["items"], source["items"]):
        if previous.get("withdrawn") and not i.get("withdrawn") or previous.get("done") and not i.get("done"):
            raise ValueError("Prior withdrawals and compliance cannot be lost")
        if kind in SUPPLEMENTAL_TYPES and i.get("due", "") != previous.get("due", ""):
            raise ValueError("Supplemental orders cannot replace continuing item deadlines")
        if kind not in SUPPLEMENTAL_TYPES and s.get("originalDues", {}).get(str(i["no"])) != previous.get("due", ""):
            raise ValueError("Extension source deadlines must match the issued case")


def _external_release_mismatch(s, visit):
    return (
        visit.get("purpose") != "occupancyRelease"
        or visit.get("sourceDocId") != s.get("releases")
        or visit.get("inspectionReference") != s.get("releaseInspectionRef")
        or visit.get("inspectorId") != s.get("releaseInspectorId")
        or visit.get("time", "") != s.get("releaseInspectionTime", "")
    )


def _restriction_scope_mismatch(old, s):
    return (
        not old
        or old["special"]["scope"] != s.get("scope")
        or s.get("scope") == "unit"
        and old["special"].get("unit", "") != s.get("unit", "")
        or s.get("releaseInspection", "") < old["special"].get("effective", "")
    )


def _release_visit(record, s, visits, external):
    release_id = s.get("verifiedReleaseVisitId") if external else s.get("releaseVisitId")
    visit = next((r for r in visits if r.get("id") == release_id), None)
    if not visit or visit.get("caseId") != record["case"]["id"] or visit.get("date") != s.get("releaseInspection"):
        raise ValueError("The written release needs its actual verified physical reinspection record")
    return visit


def _special_publication_release(*, record, s, documents, superseded, voided, visits):
    old = next((d for d in _store().active_restrictions(documents, superseded, voided) if d["id"] == s.get("releases")), None)
    external = s.get("releaseVisitId") == "external"
    visit = _release_visit(record, s, visits, external)
    if external and _external_release_mismatch(s, visit):
        raise ValueError("The external release must match its verified inspection facts")
    if _restriction_scope_mismatch(old, s):
        raise ValueError("Release requires an active restriction of the exact scope and a later verified reinspection")


def _special_publication_referral(*, live, kind, s, correction, new_action):
    referred = any(d.get("type") in ("referral", "referralUpdate") for d in live)
    # R62 (owner, Development 3): a referred case allows only an Update for Case Referral or a Compliance Letter; the
    # former approved emergency / occupancy exception for scoped orders is removed. Correcting a document issued
    # before the referral remains possible.
    historical_exception = (
        not new_action and kind in SUPPLEMENTAL_TYPES and s.get("emergencyApproved") is True and str(s.get("referralCoordination", "")).strip()
    )
    if referred and not correction and not historical_exception:
        raise ValueError("A referred case permits only an Update for Case Referral or a Compliance Letter")


def _special_publication_followup(*, snap, documents, superseded, voided, visits, live, kind, s, rid):
    source = _special_publication_source(snap=snap, documents=documents, superseded=superseded, voided=voided, kind=kind, rid=rid)
    if rid:
        _special_publication_visit(snap=snap, source=source, visits=visits, live=live, kind=kind, rid=rid)
    else:
        _special_publication_administration(snap=snap, source=source, visits=visits)
    _special_publication_retained_items(snap=snap, source=source, kind=kind, s=s)
    if kind not in SUPPLEMENTAL_TYPES and (source.get("type") == "compliance" or not snap["items"]):
        raise ValueError("A completed case cannot receive a new extension")


def validate_special_publication(record, snap, documents, superseded, voided, visits, correction=False, new_action=True):
    if record.get("schema") not in (4, 5):
        raise ValueError("R26 actions require schema 4; update the writer and helper together")
    kind, s, rid = snap["type"], snap.get("special", {}), snap.get("fromReinspId")
    live = [d[0] for key, d in documents.items() if key not in superseded and key not in voided]
    _special_publication_referral(live=live, kind=kind, s=s, correction=correction, new_action=new_action)
    if snap.get("initialAction"):
        if kind not in SUPPLEMENTAL_TYPES or any(d.get("type") not in SUPPLEMENTAL_TYPES for d in live):
            raise ValueError("Use the current case source for this action")
    else:
        _special_publication_followup(
            snap=snap, documents=documents, superseded=superseded, voided=voided, visits=visits, live=live, kind=kind, s=s, rid=rid
        )
    if kind == "noOccupancy" and s.get("mode") == "release":
        _special_publication_release(record=record, s=s, documents=documents, superseded=superseded, voided=voided, visits=visits)
