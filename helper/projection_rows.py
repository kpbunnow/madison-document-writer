"""Report rows of the reporting projection: citations, visit outcomes and histories, violation rows, case identity and standing, restrictions, extensions, snow inspections, visits, documents, corrections and referrals. The exact mirror of the matching case_projection.js functions.

Names that tests substitute on case_projection are read through case_projection when each operation runs (the delegates
below and the `_case_projection().name` reads); case_projection re-exports every name defined here.
"""

from citation_disposition import citation_only_closed, citation_only_item, citation_only_followup
from projection_values import S, UNDEF, clone, get, items, jand, jeq, jlen, jor, jstr, keys, norm_parcel, truthy, utf16
import re


def _case_projection():
    import case_projection

    return case_projection


def add_days(*args, **kwargs):
    return _case_projection().add_days(*args, **kwargs)


def continuing_items(*args, **kwargs):
    return _case_projection().continuing_items(*args, **kwargs)


def ends(*args, **kwargs):
    return _case_projection().ends(*args, **kwargs)


def issued_by(*args, **kwargs):
    return _case_projection().issued_by(*args, **kwargs)


def issued_day(*args, **kwargs):
    return _case_projection().issued_day(*args, **kwargs)


def money_num(*args, **kwargs):
    return _case_projection().money_num(*args, **kwargs)


def record_day(*args, **kwargs):
    return _case_projection().record_day(*args, **kwargs)


def respondent_key(*args, **kwargs):
    return _case_projection().respondent_key(*args, **kwargs)


def snow_case(*args, **kwargs):
    return _case_projection().snow_case(*args, **kwargs)


def snow_doc(*args, **kwargs):
    return _case_projection().snow_doc(*args, **kwargs)


def starts(*args, **kwargs):
    return _case_projection().starts(*args, **kwargs)


def supplemental(*args, **kwargs):
    return _case_projection().supplemental(*args, **kwargs)


def violation_type(*args, **kwargs):
    return _case_projection().violation_type(*args, **kwargs)


def citation_row(d, it, c, name_of):
    return {
        "num": c["num"],
        "no": jstr(jor(get(it, "no"), "")),
        "ordinance": jor(get(c, "ord"), get(jor(get(it, "sections"), []), 0), ""),
        "desc": jor(get(c, "desc"), ""),
        "issued": issued_day(d),
        "courtDate": jor(get(c, "courtDate"), ""),
        "amount": money_num(get(c, "amount")),
        "tier": jor(get(c, "tier"), ""),
        "overrideBasis": jor(get(c, "overrideBasis"), None),
        "caseType": jor(get(d, "caseType"), get(d, "frozen", "case", "caseType"), ""),
        "by": issued_by(d, name_of),
    }


def citation_rows(live, name_of):
    citations, seen = [], set()
    for d in live:
        if get(d, "type") != "citation":
            continue
        for it in items(d):
            c = get(jor(get(d, "cits"), {}), jstr(get(it, "id")))
            if truthy(get(it, "withdrawn")) or not truthy(get(it, "cite")) or not truthy(c) or not truthy(get(c, "num")) or jstr(c["num"]) in seen:
                continue
            seen.add(jstr(c["num"]))
            citations.append(citation_row(d, it, c, name_of))
    return citations


def apply_visit_result(outcome, r, res):
    """What the visits say about one numbered item, in visit order."""
    if not truthy(get(res, "carried")):
        outcome["n"] += 1
        outcome["last"] = res["oc"]
    if jeq(res["oc"], "corrected"):
        if not outcome["done"]:
            outcome["done"] = True
            outcome["done_on"] = jor(get(res, "on"), get(r, "date"), "")
    elif not truthy(get(res, "carried")):
        outcome["done"], outcome["done_on"] = False, ""


def visit_outcome(visits, no_of, no):
    outcome = {"done": False, "done_on": "", "last": "", "n": 0}
    for r in visits:
        results = jor(get(r, "results"), {})
        for id_ in keys(results):
            if no_of.get(jstr(get(r, "sourceDocId")) + ":" + id_, UNDEF) != no:
                continue
            res = results[id_]
            if not truthy(res) or not truthy(get(res, "oc")):
                continue
            apply_visit_result(outcome, r, res)
    return outcome


def citation_disposition_day(docs, no, current_only=False):
    source = next(
        (
            d
            for d in docs
            if get(d, "type") == "citation"
            and truthy(get(d, "issuanceGroup"))
            and not truthy(get(d, "fromReinspId"))
            and (not current_only or not truthy(get(d, "void")) and not truthy(get(d, "superseded")))
            and any(jstr(get(item, "no")) == no and citation_only_item(item) for item in items(d))
        ),
        None,
    )
    return issued_day(source) if source is not None else ""


def citation_closure_day(d, docs):
    root = next((item for item in docs if get(item, "id") == jor(get(d, "revision", "rootId"), get(d, "id"))), d)
    return issued_day(root) if citation_only_closed({**root, "void": False, "superseded": False}) else starts(d)


def document_history(docs, no):
    history = []
    for d in docs:
        if supplemental(d):
            continue
        item = next((i for i in items(d) if jstr(jor(get(i, "no"), "")) == no), None)
        if item is not None:
            history.append(
                {
                    "docId": get(d, "id"),
                    "issued": starts(d),
                    "effectiveFrom": starts(d),
                    "effectiveTo": ends(d),
                    "void": truthy(get(d, "void")),
                    "voidAt": record_day(get(d, "void", "at")) if truthy(get(d, "void")) else "",
                    "done": truthy(get(item, "done")),
                    "doneOn": jor(get(item, "doneOn"), ""),
                    "withdrawn": truthy(get(item, "withdrawn")),
                    "due": jor(get(item, "due"), ""),
                    **(
                        {"citationClosedOn": citation_disposition_day(docs, no)}
                        if citation_only_item(item)
                        and (get(d, "type") == "citation" or citation_only_followup(d))
                        and citation_disposition_day(docs, no)
                        else {}
                    ),
                    "title": jor(get(item, "title"), ""),
                    "sections": jor(get(item, "sections"), []),
                    **violation_type(item),
                }
            )
    return history


def _visit_source_item(docs, r, no):
    """The visited item numbered `no`, or UNDEF when a primary follow-up already records this visit."""
    if any(not supplemental(d) and jeq(get(d, "fromReinspId"), get(r, "id")) for d in docs):
        return UNDEF
    parent = next((d for d in docs if jeq(get(d, "id"), get(r, "sourceDocId"))), None)
    return next((i for i in items(parent) if jstr(get(i, "no")) == no), UNDEF) if parent is not None else UNDEF


def visit_history(docs, visits, no):
    entries = []
    for r in visits:
        source_item = _visit_source_item(docs, r, no)
        if not truthy(source_item):
            continue
        if not isinstance(get(r, "results"), dict):
            raise TypeError("visit without results")
        res = r["results"].get(jstr(get(source_item, "id")), UNDEF)
        if truthy(res) and not (citation_only_item(source_item) and truthy(get(res, "carried"))):
            corrected = jeq(get(res, "oc"), "corrected")
            entries.append(
                {
                    "docId": get(r, "id"),
                    "issued": get(r, "date"),
                    "effectiveFrom": get(r, "date"),
                    "effectiveTo": "",
                    "done": corrected,
                    "doneOn": jor(get(res, "on"), get(r, "date")) if corrected else "",
                    "withdrawn": truthy(get(source_item, "withdrawn")),
                    "due": jor(get(source_item, "due"), ""),
                    "title": jor(get(source_item, "title"), ""),
                    "sections": jor(get(source_item, "sections"), []),
                    **violation_type(source_item),
                }
            )
    return entries


def _projected_done(ctx, x, no, done_on):
    """Done state from the case's continuing items; one summary's rows share this result."""
    # First computed at the original validation checkpoint.
    if "continuing_items" not in ctx:
        ctx["continuing_items"] = continuing_items(ctx["last_items"], ctx["visits"])
    projected = next((i for i in ctx["continuing_items"] if jstr(get(i, "no")) == no), None)
    projected = x if projected is None else projected
    return truthy(get(projected, "done")), jor(get(projected, "doneOn"), done_on) if truthy(get(projected, "done")) else ""


def _sorted_history(docs, visits, no):
    history = document_history(docs, no)
    history.extend(visit_history(docs, visits, no))
    if any(not isinstance(h["effectiveFrom"], str) for h in history):
        raise TypeError("history entry without a date")
    history.sort(key=lambda h: utf16(h["effectiveFrom"]))
    return history


def _citation_closed(docs, no, current):
    return (
        {"citationClosedOn": citation_disposition_day(docs, no, True)}
        if citation_only_item(current) and citation_disposition_day(docs, no, True)
        else {}
    )


def violation_row(ctx, it):
    docs, visits, no_of, last_items, citations = ctx["docs"], ctx["visits"], ctx["no_of"], ctx["last_items"], ctx["citations"]
    no = jstr(jor(get(it, "no"), ""))
    outcome = visit_outcome(visits, no_of, no)
    done, done_on = outcome["done"], outcome["done_on"]
    x = next((i for i in items(last_items) if jstr(jor(get(i, "no"), "")) == no), UNDEF) if last_items is not None else None
    if truthy(x):
        done, done_on = _projected_done(ctx, x, no, done_on)
    history = _sorted_history(docs, visits, no)
    current = x if truthy(x) else it
    kind = violation_type(current)
    return {
        "dueExempt": jor(get(current, "dueExempt"), ""),
        **_citation_closed(docs, no, current),
        "no": no,
        "title": jor(get(current, "title"), ""),
        "sections": list(jor(get(current, "sections"), [])),
        "type": kind["key"],
        "typeLabel": kind["label"],
        "withdrawn": truthy(get(current, "withdrawn")),
        "withdrawalReason": jor(get(current, "withdrawalReason"), ""),
        "typeHow": kind["how"],
        "history": history,
        "due": jor(get(x, "due"), "") if truthy(x) else jor(get(it, "due"), ""),
        "done": done,
        "doneOn": done_on,
        "lastOutcome": outcome["last"],
        "visits": outcome["n"],
        "cited": sum(1 for c in citations if c["no"] == no),
    }


def zip_code(k):
    match = re.search(r"\b(\d{5})(?:-\d{4})?" + S + "*$", jstr(jor(get(k, "siteCity"), "")), re.A)
    return match[1] if match else ""


def case_identity(k, zip_, name_of):
    return {
        "caseType": jor(get(k, "caseType"), ""),
        "number": jor(get(k, "number"), ""),
        "address": jor(get(k, "address"), ""),
        "siteCity": jor(get(k, "siteCity"), ""),
        "zip": zip_,
        "parcel": jor(get(k, "parcel"), ""),
        "parcelKey": norm_parcel(get(k, "parcel")),
        "description": jor(get(k, "description"), ""),
        "inspectorId": jor(get(k, "inspectorId"), ""),
        "inspector": name_of(get(k, "inspectorId")),
        "opened": jor(get(k, "date"), ""),
    }


def _snow_closed_on_filing(k, last_doc):
    return snow_case(k) and last_doc is not None and truthy(get(last_doc, "filedAt")) and not jeq(get(last_doc, "frozen", "snowCloseOnFiling"), False)


def _closed_on(facts, last_doc, snow_closed):
    if snow_closed:
        return record_day(get(last_doc, "filedAt"))
    if facts.comp is not None:
        return starts(facts.comp)
    if citation_only_closed(facts.last_items):
        return citation_closure_day(facts.last_items, facts.docs)
    return ""


def case_standing(k, facts, status):
    notice, live, last_doc = facts.notice, facts.live, facts.last_doc
    notice_doc = next((d for d in live if get(d, "type") == "notice"), None)
    snow_closed = _snow_closed_on_filing(k, last_doc)
    return {
        "noticeIssued": issued_day(notice if notice_doc is None else notice_doc) if notice is not None else "",
        "noticeActive": facts.notice_active,
        "status": status if facts.notice_active or live else "Withdrawn" if notice is not None else "Not issued",
        "closedOn": _closed_on(facts, last_doc, snow_closed),
    }


def case_ownership(k, printed):
    return {
        "ownerAddressKey": respondent_key(k),
        "owner": jor(get(k, "owner"), get(printed, "owner"), ""),
        "ownerAddr": list(jor(get(k, "ownerAddr"), get(printed, "ownerAddr"), [])),
        "historic": truthy(get(k, "historic")),
        "landmark": truthy(get(k, "landmark")),
    }


def restriction_rows(restrictions):
    return [
        {
            "id": get(d, "id"),
            "scope": get(d, "special", "scope"),
            "unit": jor(get(d, "special", "unit"), ""),
            "effective": get(d, "special", "effective"),
            "posting": get(d, "special", "posting"),
            "conditions": get(d, "special", "releaseConditions"),
        }
        for d in restrictions
    ]


def conditional_extension_rows(live):
    return [
        {
            "id": get(d, "id"),
            "reviewDate": get(d, "special", "reviewDate"),
            "contactBy": add_days(get(d, "special", "reviewDate"), -7) if truthy(get(d, "special", "reviewDate")) else "",
            "expiryDate": jor(get(d, "special", "expiryDate"), "") if jeq(get(d, "special", "expiryMode"), "fixed") else "",
            "affected": jor(get(d, "special", "affected"), []),
        }
        for d in live
        if get(d, "type") == "vacancyExtension"
    ]


def snow_inspection_rows(live, k, workspace, name_of):
    return [
        {
            "id": get(d, "snowInspectionId"),
            "docId": get(d, "id"),
            "date": get(d, "inspDate"),
            "time": get(d, "inspTime"),
            "inspector": jor(get(d, "frozen", "inspector", "name"), name_of(get(d, "issuedBy"))),
            "snow": clone(get(d, "snow")),
            "citationNumber": jor(get(jor(get(d, "cits"), {}), *(keys(jor(get(d, "cits"), {}))[:1] or [""]), "num"), ""),
        }
        for d in live
        if snow_doc(d, k, workspace)
    ]


def visit_rows(visits, no_of, name_of):
    return [
        {
            "date": jor(get(r, "date"), ""),
            "purpose": jor(get(r, "purpose"), "violation"),
            "inspector": jor(get(r, "inspector", "name"), name_of(get(r, "inspectorId"))),
            "results": [
                {"no": jor(no_of.get(jstr(get(r, "sourceDocId")) + ":" + id_, UNDEF), ""), "oc": get(r, "results", id_, "oc")}
                for id_ in keys(jor(get(r, "results"), {}))
                if truthy(get(jor(get(r, "results", id_), {}), "oc")) and not truthy(get(jor(get(r, "results", id_), {}), "carried"))
            ],
        }
        for r in visits
    ]


def document_rows(docs, name_of):
    return [
        {
            "special": clone(d["special"]) if truthy(get(d, "special")) else None,
            "serviceRecords": jor(get(d, "serviceRecords"), []),
            "id": get(d, "id"),
            "type": get(d, "type"),
            "label": jor(_case_projection().DOC_LABELS.get(get(d, "type"), UNDEF) if isinstance(get(d, "type"), str) else UNDEF, get(d, "type")),
            "issued": issued_day(d),
            "effectiveFrom": starts(d),
            "effectiveTo": ends(d),
            "recordedAt": get(d, "issuedAt"),
            "allWithdrawn": jlen(items(d)) > 0 and all(truthy(get(i, "withdrawn")) for i in items(d)),
            **({"citationOnlyClosed": True} if citation_only_closed({**d, "void": False, "superseded": False}) else {}),
            "revision": jor(get(d, "revision"), None),
            "superseded": truthy(get(d, "superseded")),
            "voidAt": record_day(get(d, "void", "at")) if truthy(get(d, "void")) else "",
            "annotations": jor(get(d, "annotations"), []),
            "reconciliation": jor(get(d, "reconciliation"), None),
            "by": issued_by(d, name_of),
            "void": truthy(get(d, "void")),
            "voidReason": jor(get(d, "void", "reason"), "") if truthy(get(d, "void")) else "",
            "replaces": jor(get(d, "replaces"), ""),
            "accelaAt": jor(get(d, "accelaAt"), ""),
            "accelaRef": jor(get(d, "accelaRef"), ""),
        }
        for d in docs
    ]


def correction_rows(f, name_of):
    return [
        {
            "at": get(e, "at"),
            "by": name_of(get(e, "by")),
            "docId": get(e, "payload", "docId"),
            "replaces": get(e, "payload", "replaces"),
            "reason": get(e, "payload", "reason"),
            "changes": clone(jor(get(e, "payload", "changes"), [])),
            "caseChanges": clone(jor(get(e, "payload", "caseChanges"), {})),
        }
        for e in jor(get(f, "events"), [])
        if get(e, "type") == "correction.issued"
    ]


def referral_rows(live, k, name_of):
    return [
        {
            "id": get(d, "id"),
            "issued": issued_day(d),
            "by": issued_by(d, name_of),
            "owner": jor(get(jor(jand(get(d, "frozen"), get(d, "frozen", "case")), k), "owner"), ""),
            "ownerAddr": list(jor(get(jor(jand(get(d, "frozen"), get(d, "frozen", "case")), k), "ownerAddr"), [])),
        }
        for d in live
        if get(d, "type") == "referral"
    ]
