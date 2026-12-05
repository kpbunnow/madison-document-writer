"""Field rules for scoped special documents (validate_special_fields): scope, release, restriction, best-interest and vacancy dates, selected and all-item facts, occupancy and nuisance facts. Read-only.

Names that tests substitute on special_documents are read through special_documents when each operation runs (the delegates
below and the `_special_documents().name` reads); special_documents re-exports every name defined here.
"""

from citation_disposition import citation_only_item
import datetime
import re


def _special_documents():
    import special_documents

    return special_documents


def calendar_date(*args, **kwargs):
    return _special_documents().calendar_date(*args, **kwargs)


def city_day(*args, **kwargs):
    return _special_documents().city_day(*args, **kwargs)


def extension_format(*args, **kwargs):
    return _special_documents().extension_format(*args, **kwargs)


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
    selected = _outstanding_selected(snap, affected)
    assert_fact(len(selected) == len(affected), "Affected items must be outstanding source items")
    assert_fact(s.get("noSafety") is True, "Extensions must exclude reviewed safety and urgent obligations")
    if not simple_best:
        require("safetyBasis")
    originals = s.get("originalDues", {})
    assert_fact(isinstance(originals, dict), "Retain source deadlines")
    assert_fact(_unselected_unchanged(snap, affected, originals), "Unselected item deadlines cannot change")
    if simple_best:
        require("reason")
    elif kind == "bestInterestExtension":
        _validate_reviewed_best_interest(require=require, assert_fact=assert_fact, s=s, selected=selected, originals=originals, mailed=mailed)
    else:
        _validate_reviewed_vacancy(require=require, assert_fact=assert_fact, s=s, mailed=mailed, snap=snap)
    _validate_selected_deadlines(assert_fact=assert_fact, s=s, kind=kind, selected=selected, snap=snap, mailed=mailed, originals=originals)


def _outstanding_selected(snap, affected):
    return [
        i for i in snap["items"] if str(i.get("no")) in affected and (not i.get("done")) and (not i.get("withdrawn")) and not citation_only_item(i)
    ]


def _unselected_unchanged(snap, affected, originals):
    return all((i.get("due", "") == originals.get(str(i.get("no")), i.get("due", "")) for i in snap["items"] if str(i.get("no")) not in affected))


def _validate_selected_deadlines(*, assert_fact, s, kind, selected, snap, mailed, originals):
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
    if snap.get("initialAction") and kind not in _special_documents().SUPPLEMENTAL_TYPES:
        raise ValueError("Initial emergency actions must be scoped orders")
    if not calendar_date(inspected):
        raise ValueError("The document needs its actual factual inspection date")
