"""Special documents: Summary and Non-summary Abatement, No Occupancy, and the Best Interest and Vacancy Extensions.

Field rules (validate_special_fields) and publication rules (validate_special_publication) for these families, read-only
over the supplied snapshot and history. case_store keeps locking, history replay, atomic publication and integrity and
re-exports these names for its callers and retained references.

Calendar and record lookups are case_store's: retained differential tests substitute calendar_date, city_day,
current_document, continuing_items and active_restrictions there, so the delegates below (and the one active_restrictions
call inside a release check) read them from case_store when each check runs.
"""

import datetime
import re

from citation_disposition import citation_only_item, validate_carried_citation_only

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


def _validate_reviewed_scope(*, require, assert_fact, s, check_date_window, at):
    """Preserve the historical special-format check order."""
    require("reviewer", "reviewRef", "codeSource", "codeRevision", "authority", "signerName", "signerTitle", "delegation")
    assert_fact(
        s.get("reviewed") is True
        and calendar_date(s.get("reviewDateLegal"))
        and (not check_date_window or s["reviewDateLegal"] <= city_day(at).isoformat()),
        "Current ordinance, wording, procedure and signer authority need recorded division review",
    )
    assert_fact(s.get("scope") in ("building", "unit"), "Choose an explicit scope")
    if s["scope"] == "unit":
        require("unit")


def _validate_simple_scope(*, assert_fact, s, require):
    """Preserve the historical special-format check order."""
    assert_fact(s.get("scope") in ("building", "unit"), "Choose an explicit scope")
    if s["scope"] == "unit":
        require("unit")


def _validate_release_facts(*, require, s, assert_fact, check_date_window, at):
    """Preserve the historical special-format check order."""
    require("releases", "releaseFacts", "releaseFormRef", "releaseVisitId")
    if s["releaseVisitId"] == "external":
        require("releaseInspectionRef", "releaseInspectorId")
    assert_fact(
        calendar_date(s.get("releaseInspection"))
        and s["releaseInspection"] <= s["effective"]
        and (not check_date_window or s["releaseInspection"] <= city_day(at).isoformat()),
        "Record the actual release reinspection",
    )
    assert_fact(
        s.get("placardRemoved") is True
        and calendar_date(s.get("removalDate"))
        and (s["removalDate"] <= s["effective"])
        and (not check_date_window or s["removalDate"] <= city_day(at).isoformat()),
        "Record actual placard removal before written permission",
    )


def _validate_restriction_facts(*, require, assert_fact, s, mailed, check_date_window, at):
    """Preserve the historical special-format check order."""
    require("findings", "releaseConditions")
    assert_fact(s.get("posting") in ("posted", "pending"), "Record truthful posting status")
    if s["posting"] == "posted":
        assert_fact(
            calendar_date(s.get("postedDate"))
            and s["postedDate"] <= mailed
            and (not check_date_window or s["postedDate"] <= city_day(at).isoformat()),
            "Posting must be an actual past event",
        )
    else:
        require("prePostingRef")


def _validate_best_interest_dates(*, require, assert_fact, outstanding, mailed):
    """Preserve the historical special-format check order."""
    require("reason")
    assert_fact(all((calendar_date(i.get("due")) and i["due"] > mailed for i in outstanding)), "Each uncorrected item needs a future due date")
    dates = sorted({i["due"] for i in outstanding})
    assert_fact(
        len(dates) <= 3 and all(((datetime.date.fromisoformat(b) - datetime.date.fromisoformat(a)).days >= 7 for a, b in zip(dates, dates[1:]))),
        "Use at most three outstanding dates, seven days apart",
    )


def _validate_vacancy_dates(*, assert_fact, s, mailed, outstanding):
    """Preserve the historical special-format check order."""
    assert_fact(
        calendar_date(s.get("reviewDate"))
        and calendar_date(mailed)
        and ((datetime.date.fromisoformat(s["reviewDate"]) - datetime.date.fromisoformat(mailed)).days >= 7),
        "Record a review inspection at least seven days after mailing",
    )
    assert_fact(all((not i.get("due") for i in outstanding)), "Uncorrected Vacancy Extension items have no due date")


def _validate_reviewed_best_interest(*, require, assert_fact, s, selected, originals, mailed):
    """Preserve the historical special-format check order."""
    require("noticeRef", "reason", "intentions", "supervisor")
    assert_fact(s.get("stage") in ("administrative", "supervisory"), "Record the actual internal review stage")
    if s["stage"] == "supervisory":
        assert_fact(
            all((calendar_date(originals.get(str(i.get("no")))) and originals[str(i["no"])] < mailed for i in selected)),
            "Supervisory prosecution review requires passed deadlines",
        )


def _validate_reviewed_vacancy(*, require, assert_fact, s, mailed, snap):
    """Preserve the historical special-format check order."""
    require("vacancyFacts", "requestRef", "conditions", "expiryPolicyRef", "transferClause")
    assert_fact(
        calendar_date(s.get("reviewDate")) and s["reviewDate"] > mailed, "Record a future review appointment separately from repair deadlines"
    )
    contact_by = (datetime.date.fromisoformat(s["reviewDate"]) - datetime.timedelta(days=7)).isoformat()
    if contact_by < mailed:
        require("shortNoticeRef")
    assert_fact(
        s.get("expiryMode") in ("fixed", "review") and s.get("deadlineMode") in ("dated", "conditional"),
        "Choose the reviewed expiration and deadline models",
    )
    if s["expiryMode"] == "fixed":
        assert_fact(calendar_date(s.get("expiryDate")) and s["expiryDate"] > mailed, "Record a separate future expiration")
    if snap.get("authoringVersion", 0) >= 13:
        assert_fact(s["deadlineMode"] == "dated", "Vacancy Extensions require a new due date for each affected item")


def _validate_selected_item_dates(*, assert_fact, selected, snap, mailed, originals):
    """Preserve the historical special-format check order."""
    assert_fact(
        all((calendar_date(i.get("due")) and i["due"] > max(mailed, originals.get(str(i["no"]), "")) for i in selected)),
        "Affected items need later future deadlines",
    )
    dates = sorted({i["due"] for i in snap["items"] if not i.get("done") and (not i.get("withdrawn")) and i.get("due")})
    assert_fact(
        len(dates) <= 3 and all(((datetime.date.fromisoformat(b) - datetime.date.fromisoformat(a)).days >= 7 for a, b in zip(dates, dates[1:]))),
        "Use at most three outstanding dates, seven days apart",
    )


def _validate_all_item_facts(*, snap, s, assert_fact, kind, require, mailed):
    """Preserve the historical special-format check order."""
    outstanding = [i for i in snap["items"] if not i.get("done") and (not i.get("withdrawn")) and not citation_only_item(i)]
    affected = s.get("affected", [])
    assert_fact(
        isinstance(affected, list) and outstanding and (sorted(map(str, affected)) == sorted((str(i.get("no")) for i in outstanding))),
        "The extension covers every uncorrected item",
    )
    originals = s.get("originalDues", {})
    assert_fact(isinstance(originals, dict), "Retain source deadlines")
    assert_fact(
        all((i.get("due", "") == originals.get(str(i.get("no")), i.get("due", "")) for i in snap["items"] if i not in outstanding)),
        "Corrected item dates cannot change",
    )
    if kind == "bestInterestExtension":
        _validate_best_interest_dates(require=require, assert_fact=assert_fact, outstanding=outstanding, mailed=mailed)
    else:
        _validate_vacancy_dates(assert_fact=assert_fact, s=s, mailed=mailed, outstanding=outstanding)


def _validate_selected_item_facts(*, s, assert_fact, snap, simple_best, require, kind, mailed):
    """Preserve the historical special-format check order."""
    affected = s.get("affected", [])
    assert_fact(isinstance(affected, list) and affected and (len(set(affected)) == len(affected)), "Choose affected outstanding item numbers")
    selected = [
        i for i in snap["items"] if str(i.get("no")) in affected and (not i.get("done")) and (not i.get("withdrawn")) and not citation_only_item(i)
    ]
    assert_fact(len(selected) == len(affected), "Affected items must be outstanding source items")
    assert_fact(s.get("noSafety") is True, "Extensions must exclude reviewed safety and urgent obligations")
    if not simple_best:
        require("safetyBasis")
    originals = s.get("originalDues", {})
    assert_fact(isinstance(originals, dict), "Retain source deadlines")
    assert_fact(
        all((i.get("due", "") == originals.get(str(i.get("no")), i.get("due", "")) for i in snap["items"] if str(i.get("no")) not in affected)),
        "Unselected item deadlines cannot change",
    )
    if simple_best:
        require("reason")
    elif kind == "bestInterestExtension":
        _validate_reviewed_best_interest(require=require, assert_fact=assert_fact, s=s, selected=selected, originals=originals, mailed=mailed)
    else:
        _validate_reviewed_vacancy(require=require, assert_fact=assert_fact, s=s, mailed=mailed, snap=snap)
    if kind == "bestInterestExtension" or s.get("deadlineMode") == "dated":
        _validate_selected_item_dates(assert_fact=assert_fact, selected=selected, snap=snap, mailed=mailed, originals=originals)
    elif s.get("deadlineMode") == "conditional":
        assert_fact(
            all((i.get("due", "") == originals.get(str(i.get("no")), "") for i in selected)),
            "Conditional extensions retain the original repair dates; do not invent a replacement date",
        )


def _validate_occupancy_facts(*, assert_fact, s, snap, mailed, check_date_window, at, require):
    """Preserve the historical special-format check order."""
    assert_fact(s.get("mode") in ("restrict", "release"), "Choose restriction or documented release")
    initial = snap.get("frozen", {}).get("case", {}).get("date", "")
    assert_fact(
        calendar_date(s.get("effective"))
        and initial <= s["effective"] <= mailed
        and (not check_date_window or s["effective"] <= city_day(at).isoformat()),
        "Invalid effective restriction / release date",
    )
    if s["mode"] == "release":
        _validate_release_facts(require=require, s=s, assert_fact=assert_fact, check_date_window=check_date_window, at=at)
    else:
        _validate_restriction_facts(require=require, assert_fact=assert_fact, s=s, mailed=mailed, check_date_window=check_date_window, at=at)


def _validate_nuisance_facts(*, kind, assert_fact, s, require, mailed):
    """Preserve the historical special-format check order."""
    variants = ("junk", "sidewalk", "tree", "secure", "custom") if kind == "summaryAbatement" else ("junk", "sidewalk", "tree", "custom")
    assert_fact(s.get("variant") in variants, "Choose a supported reviewed nuisance variant")
    require("findings", "work")
    if kind == "summaryAbatement":
        require("summaryBasis")
    else:
        require("servicePlan")
        assert_fact(
            calendar_date(s.get("orderDue")) and s["orderDue"] > mailed and (s.get("remedyReviewed") is True),
            "Non-summary orders need an approved future compliance date and reviewed Circuit Court remedy",
        )
    if s["variant"] == "custom":
        require("customReviewRef")
    if s["variant"] == "tree":
        require("forestryRef")
    if s["variant"] == "secure":
        require("securingConditions")
        if s.get("boarding"):
            require("boardingRef")


def _validate_special_scope(*, simple_vacancy, assert_fact, s, require, simple_best, check_date_window, at):
    """Preserve the historical special-format check order."""
    if simple_vacancy:
        _validate_simple_scope(assert_fact=assert_fact, s=s, require=require)
    elif not simple_best:
        _validate_reviewed_scope(require=require, assert_fact=assert_fact, s=s, check_date_window=check_date_window, at=at)


def _validate_special_family(*, kind, assert_fact, s, require, mailed, snap, check_date_window, at, all_items, simple_best):
    """Preserve the historical special-format check order."""
    if kind in ("summaryAbatement", "nonSummaryAbatement"):
        _validate_nuisance_facts(kind=kind, assert_fact=assert_fact, s=s, require=require, mailed=mailed)
    elif kind == "noOccupancy":
        _validate_occupancy_facts(assert_fact=assert_fact, s=s, snap=snap, mailed=mailed, check_date_window=check_date_window, at=at, require=require)
    elif all_items:
        _validate_all_item_facts(snap=snap, s=s, assert_fact=assert_fact, kind=kind, require=require, mailed=mailed)
    else:
        _validate_selected_item_facts(s=s, assert_fact=assert_fact, snap=snap, simple_best=simple_best, require=require, kind=kind, mailed=mailed)


def validate_special_fields(snap, at=None, check_date_window=True):
    """Mirror R26 variant requirements; supplied review evidence is not role authentication."""
    kind, s = (snap["type"], snap.get("special", {}))
    simple_best = kind == "bestInterestExtension" and snap.get("authoringVersion", 0) >= 15
    all_items = extension_format(snap) == "all-items"
    simple_vacancy = all_items and kind == "vacancyExtension"
    if not isinstance(s, dict):
        raise ValueError("Document-specific facts must be an object")

    def require(*keys):
        if any((not isinstance(s.get(k), str) or not s[k].strip() or re.search("◯|\\(\\s{0,8}\\)", s[k]) for k in keys)):
            raise ValueError("Complete the required document facts: " + ", ".join(keys))

    def assert_fact(condition, message):
        if not condition:
            raise ValueError(message)

    if re.search("◯|\\(\\s{0,8}\\)|class=[\\\"\\']blank[\\\"\\']", str(snap.get("frozen", {}).get("body", ""))):
        raise ValueError("Fill all printed narrative placeholders before issuance")
    _validate_special_scope(
        simple_vacancy=simple_vacancy,
        assert_fact=assert_fact,
        s=s,
        require=require,
        simple_best=simple_best,
        check_date_window=check_date_window,
        at=at,
    )
    inspected = snap.get("inspDate") or snap.get("frozen", {}).get("case", {}).get("date", "")
    mailed = snap.get("mailed", "")
    _validate_special_family(
        kind=kind,
        assert_fact=assert_fact,
        s=s,
        require=require,
        mailed=mailed,
        snap=snap,
        check_date_window=check_date_window,
        at=at,
        all_items=all_items,
        simple_best=simple_best,
    )
    if snap.get("initialAction") and kind not in SUPPLEMENTAL_TYPES:
        raise ValueError("Initial emergency actions must be scoped orders")
    if not calendar_date(inspected):
        raise ValueError("The document needs its actual factual inspection date")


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


def _special_publication_visit(*, snap, source, visits, live, kind, rid):
    visit = next((r for r in visits if r.get("id") == rid), None)
    if (
        not visit
        or visit.get("sourceDocId") != source["id"]
        or snap.get("inspDate") != visit.get("date")
        or snap.get("inspTime", "") != visit.get("time", "")
    ):
        raise ValueError("The action must match its one verified inspection")
    existing = [d for d in live if d.get("fromReinspId") == rid]
    if any(d.get("type") == kind or kind not in SUPPLEMENTAL_TYPES and d.get("type") not in SUPPLEMENTAL_TYPES for d in existing):
        raise ValueError("This inspection already has that action or a conflicting primary follow-up")
    for i in snap["items"]:
        res = visit.get("results", {}).get(i["srcItemId"], {})
        if bool(i.get("done")) != (res.get("oc") == "corrected") or i.get("done") and i.get("doneOn") != (res.get("on") or visit["date"]):
            raise ValueError("Action outcomes must match the inspection")


def _special_publication_administration(*, snap, source, visits):
    factual = next((r for r in visits if r.get("id") == snap.get("factualVisitId")), None)
    if (
        not snap.get("administrativeAction")
        or (
            factual
            and (
                factual.get("sourceDocId") != source["id"]
                or snap.get("inspDate") != factual.get("date")
                or snap.get("inspTime", "") != factual.get("time", "")
                or snap.get("inspectorId") != factual.get("inspectorId")
            )
        )
        or (
            not factual
            and (
                snap.get("factualVisitId") or snap.get("inspDate") != (source.get("inspDate") or source.get("frozen", {}).get("case", {}).get("date"))
            )
        )
    ):
        raise ValueError("Administrative letters must cite the actual existing inspection")
    for item, prior in zip(snap["items"], continuing_items(source, visits)):
        if bool(item.get("done")) != bool(prior.get("done")) or prior.get("done") and item.get("doneOn") != prior.get("doneOn"):
            raise ValueError("Administrative actions must preserve recorded compliance")


def _special_publication_retained_items(*, snap, source, kind, s):
    for i, previous in zip(snap["items"], source["items"]):
        if previous.get("withdrawn") and not i.get("withdrawn") or previous.get("done") and not i.get("done"):
            raise ValueError("Prior withdrawals and compliance cannot be lost")
        if kind in SUPPLEMENTAL_TYPES and i.get("due", "") != previous.get("due", ""):
            raise ValueError("Supplemental orders cannot replace continuing item deadlines")
        if kind not in SUPPLEMENTAL_TYPES and s.get("originalDues", {}).get(str(i["no"])) != previous.get("due", ""):
            raise ValueError("Extension source deadlines must match the issued case")


def _special_publication_release(*, record, s, documents, superseded, voided, visits):
    old = next((d for d in _store().active_restrictions(documents, superseded, voided) if d["id"] == s.get("releases")), None)
    release_id = s.get("verifiedReleaseVisitId") if s.get("releaseVisitId") == "external" else s.get("releaseVisitId")
    visit = next((r for r in visits if r.get("id") == release_id), None)
    if not visit or visit.get("caseId") != record["case"]["id"] or visit.get("date") != s.get("releaseInspection"):
        raise ValueError("The written release needs its actual verified physical reinspection record")
    if s.get("releaseVisitId") == "external" and (
        visit.get("purpose") != "occupancyRelease"
        or visit.get("sourceDocId") != s.get("releases")
        or visit.get("inspectionReference") != s.get("releaseInspectionRef")
        or visit.get("inspectorId") != s.get("releaseInspectorId")
        or visit.get("time", "") != s.get("releaseInspectionTime", "")
    ):
        raise ValueError("The external release must match its verified inspection facts")
    if (
        not old
        or old["special"]["scope"] != s.get("scope")
        or s.get("scope") == "unit"
        and old["special"].get("unit", "") != s.get("unit", "")
        or s.get("releaseInspection", "") < old["special"].get("effective", "")
    ):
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
