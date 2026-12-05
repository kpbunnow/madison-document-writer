"""Independent helper interpreter of the generated, shared citation policy."""

from administrative_basis import validate_basis as shared_validate_basis  # noqa: F401 - tests substitute it here; pricing_validation reads it here
from runtime_paths import resource
from projection_values import norm_parcel as normalized_parcel

import calendar
from datetime import date
from functools import lru_cache
import json
from pricing_amounts import (  # noqa: F401 - callers and tests use these names here
    _base_measurements_valid,
    _measured_base_cents,
    base_cents,
    court_cents,
    assessment_cents,
)
from pricing_validation import (  # noqa: F401 - callers and tests use these names here
    _validate_snow_pricing,
    _retains_pricing_basis,
    _validate_building_size_row,
    _site_window,
    _validate_pricing_selection,
    _validate_calculated_deposit_mode,
    _validate_pricing_override_history,
    _scheduled_pricing_tier,
    _validate_scheduled_deposit,
    validate_pricing,
)
import re


@lru_cache(maxsize=1)
def policy():
    return json.loads(resource("citation_policy.json").read_text(encoding="utf-8"))


# The same explicit whitespace set as citation_policy.js: Python's and JavaScript's \\s differ (U+0085, U+FEFF and the
# separators U+001C to U+001F), so neither runtime's class is used for ordinance text.
WHITESPACE = "[\t\n\x0b\x0c\r \x1c-\x1f\x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+"


# JavaScript's parseInt skips only its own white space and line terminators before the number.
PARSE_INT_SPACE = "[\t\n\x0b\x0c\r \xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]"


def canonical_ordinance(value):
    p = policy()
    text = re.sub(WHITESPACE, "", str(value or ""))
    text = re.sub(p["prefix"], "", text, flags=re.I | re.ASCII)
    text = re.sub("^sps", "SPS", text, flags=re.I | re.ASCII)
    text = re.sub(r"\(([^)]+)\)", lambda m: "(" + m[1].lower() + ")", text)
    if re.search(r"\)[0-9]+$", text):
        text += "."
    return text if re.fullmatch(p["grammar"], text, flags=re.ASCII) else ""


def item_key(item):
    if item.get("libraryKey"):
        return item["libraryKey"]
    lib = item.get("lib")
    return json.dumps([lib.get(k) for k in ("c", "g", "o")], separators=(",", ":")) if lib else ""


def _exact_schedule(exact, entry_id):
    if entry_id:
        return next((e for e in exact if e["id"] == entry_id), None)
    if len(exact) == 1 or all(e.get("rule") == exact[0].get("rule") and e.get("rule") for e in exact):
        return exact[0]
    return None


def _schedule_mapping(p, charge, library_key):
    return next((m for m in p["itemMappings"].get(library_key, []) if m["chargedOrdinance"] == charge), None) or p["chargeMappings"].get(charge)


def _mapped_schedule(p, mapping):
    if mapping and mapping["status"] in ("verified", "calculated"):
        mapped = [e for e in p["entries"] if e["ordinance"] == mapping["scheduleOrdinance"]]
        if len(mapped) == 1:
            return mapped[0]
    return None


def _has_parent_schedule(p, charge):
    return any(charge.startswith(e["ordinance"]) and re.match(r"[\(\d]", charge[len(e["ordinance"]) :]) for e in p["entries"])


def _broader_schedule(p, charge):
    if _has_parent_schedule(p, charge):
        return None
    children = [e for e in p["entries"] if e["ordinance"].startswith(charge + "(")]
    if len(children) == 1:
        return children[0]
    section = re.match(r"(\d+)\.(\d+)", charge)
    fallback = next((e for e in p["fallback"] if section[1] in e["ch"] or section[0] in e["sec"]), None)
    return dict(fallback, id=fallback["id"] + ":" + charge) if fallback else None


def resolve(ordinance, library_key="", entry_id="", at=None):
    p, charge = policy_at(at) if at else policy(), canonical_ordinance(ordinance)
    if not charge or charge in p["excludedPhantoms"] or charge.startswith("SPS"):
        return None
    exact = [e for e in p["entries"] if e["ordinance"] == charge]
    mapping = _schedule_mapping(p, charge, library_key)
    if mapping and mapping["status"] == "manual-only" and not (at and at >= "2026-10-11" and exact):
        return None
    if exact:
        return _exact_schedule(exact, entry_id)
    mapped = _mapped_schedule(p, mapping)
    if mapped is not None:
        return mapped
    return _broader_schedule(p, charge)


def ready(entry):
    return bool(
        entry
        and (
            (entry.get("rule") or {}).get("kind") not in (None, "not-determined")
            or entry["status"] == "verified"
            and not entry.get("stale")
            and entry["tiers"]
        )
    )


def ordinal(tier):
    """The browser's tierOrdinal: parseInt of the text (leading whitespace and a sign allowed), at least 1."""
    match = re.match(PARSE_INT_SPACE + "*([+-]?[0-9]+)", str(tier))
    return max(1, int(match[1])) if match else 1


def tier_label(n):
    return str(n) + ("st" if n == 1 else "nd" if n == 2 else "rd" if n == 3 else "th")


def respondent_key(case):
    parsed = case.get("ownerAddressParsed", {})
    if parsed.get("accepted") and parsed.get("acceptedLines") == case.get("ownerAddr"):
        return parsed.get("ownerKey", "")
    lines = [str(x).strip() for x in case.get("ownerAddr", []) if str(x).strip()]
    zipcode = re.search(r"([0-9]{5})(?:-[0-9]{4})?\s*$", lines[-1] if lines else "")
    street = next((x for x in reversed(lines[:-1]) if re.match(r"^([0-9]|P\.?\s*O\.?\s*BOX\b|POBOX\b)", x, re.I)), None)
    if not zipcode or not street:
        return ""
    street = re.sub(r"\bP\.?\s*O\.?\s*BOX\b|\bPOBOX\b", "PO BOX", street.upper())
    street = re.sub(r"#\s*", " UNIT ", street)
    street = re.sub(r"\s+", " ", re.sub(r"[^A-Z0-9 /-]", " ", street)).strip()
    street = " ".join(policy()["streetWords"].get(w, w) for w in street.split()).replace("UNIT UNIT", "UNIT")
    return street + "|" + zipcode[1]


def defendant_key(case):
    """The respondent for pricing: the Violator's mailing address when one is set on a non-snow case, otherwise the
    owner's. Mirrors citation_policy.js defendantKey; the case summary keeps the owner key."""
    copies = case.get("ccList") if isinstance(case.get("ccList"), list) else []
    violator = next((c for c in copies if isinstance(c, dict) and c.get("kind") == "Violator"), None)
    if violator is None or case.get("caseType") == "snow-10.28":
        return respondent_key(case)
    parsed = violator.get("addressParsed")
    return respondent_key(
        {"ownerAddr": [violator.get("addr", ""), violator.get("city", "")], "ownerAddressParsed": parsed if isinstance(parsed, dict) else {}}
    )


# R34: property matching for site and site-season windows; mirrors modules/citation_policy.js exactly.


def property_key(address):
    text = str(address or "").split(",")[0].upper()
    text = re.sub(r"#\s*", " UNIT ", text)
    text = re.sub(r"[^A-Z0-9 /-]", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    if not re.match(r"\d", text):
        return ""
    words = policy().get("streetWords", {})
    return re.sub(r"\bUNIT UNIT\b", "UNIT", " ".join(words.get(w, w) for w in text.split(" ")))


def same_site(a, b):
    pa, pb = normalized_parcel(a.get("parcel")), normalized_parcel(b.get("parcel"))
    if pa and pb:
        return pa == pb
    ka, kb = property_key(a.get("address")), property_key(b.get("address"))
    if ka or kb:
        return bool(ka) and ka == kb
    ra = str(a.get("address") or "").strip().upper()
    return bool(ra) and ra == str(b.get("address") or "").strip().upper()


def site_basis(case):
    return "parcel" if normalized_parcel(case.get("parcel")) else "address" if property_key(case.get("address")) else "unavailable"


def season_start(day, start_month_day="07-01"):
    anchor = date.fromisoformat(day) if isinstance(day, str) else day
    month, day_number = map(int, start_month_day.split("-"))
    year = anchor.year - (1 if (anchor.month, anchor.day) < (month, day_number) else 0)
    return date(year, month, day_number)


def within_window(prior_date, violation_date, window):
    try:
        previous, anchor = date.fromisoformat(prior_date), date.fromisoformat(violation_date)
    except ValueError, TypeError:
        return False
    if previous > anchor:
        return False
    if isinstance(window, str):
        return True
    if window.get("kind") == "site-season":
        return previous >= season_start(anchor, window.get("startMonthDay", "07-01"))
    months = window.get("months") or 12 * window["years"]
    y, m = divmod(anchor.year * 12 + anchor.month - 1 - months, 12)
    cutoff = date(y, m + 1, min(anchor.day, calendar.monthrange(y, m + 1)[1]))
    return previous >= cutoff


def _prior_site_owner(entry, case, respondent):
    site_season = isinstance(entry["window"], dict) and entry["window"].get("kind") == "site-season"
    different_owner = str(case.get("owner", "")).strip().upper() != str(respondent.get("owner", "")).strip().upper()
    if site_season and different_owner and not policy().get("snowCountPriorDifferentOwner", True):
        return None
    if entry["window"] == "site" or site_season:
        if not same_site(case, respondent):
            return None
    elif not defendant_key(respondent) or defendant_key(case) != defendant_key(respondent):
        return None
    return site_season, different_owner


def _prior_charge_date(entry, item, cit, snap, case, violation_date, seen):
    """The observed date of a not-yet-counted prior charge under the same schedule entry and window, or None."""
    resolved = resolve(cit.get("ord"), item_key(item), cit.get("scheduleEntryId", ""), at=cit.get("pricedOn") or cit.get("issued"))
    observed = cit.get("violDate") or snap.get("inspDate") or case.get("date")
    if not resolved or resolved["id"] != entry["id"] or not within_window(observed, violation_date, entry["window"]) or cit.get("num") in seen:
        return None
    return observed


def _site_season_identity(snap, case, different_owner):
    return {
        "differentOwner": different_owner,
        "inspectionId": str(snap.get("inspDate") or case.get("date")) + "T" + str(snap.get("inspTime") or case.get("time", "")),
    }


def _append_prior_record(entry, respondent, violation_date, record, out, seen):
    case, snap = record["case"], record["document"]
    eligibility = _prior_site_owner(entry, case, respondent)
    if eligibility is None:
        return
    site_season, different_owner = eligibility
    for item in snap.get("items", []):
        if not item.get("cite") or item.get("withdrawn"):
            continue
        cit = snap.get("cits", {}).get(item["id"], {})
        observed = _prior_charge_date(entry, item, cit, snap, case, violation_date, seen)
        if observed is None:
            continue
        seen.add(cit.get("num"))
        out.append(
            {
                "number": cit.get("num"),
                "date": observed,
                "caseNumber": case.get("number"),
                **(_site_season_identity(snap, case, different_owner) if site_season else {}),
            }
        )


def prior_offenses(entry, respondent, violation_date, history, staged=()):
    out, seen = [], set()
    for record in history:
        _append_prior_record(entry, respondent, violation_date, record, out, seen)
    return out + [s for s in staged if s["entryId"] == entry["id"] and within_window(s["date"], violation_date, entry["window"])]


def cents(value):
    text = str(value)
    if isinstance(value, bool) or not re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.[0-9]{1,2})?", text):
        return None
    whole, _, fraction = text.partition(".")
    result = int(whole) * 100 + int(fraction.ljust(2, "0") or "0")
    return result if result <= 9007199254740991 else None


def policy_at(at):
    date.fromisoformat(at)
    p = policy()
    return _policy_at(at, p["versionHash"], id(p))


@lru_cache(maxsize=128)
def _policy_at(at, version_hash, identity):
    p = dict(policy())
    if not p.get("parameters"):
        return p

    def pick(rows):
        return next(v for v in rows if (v.get("from") is None or v["from"] <= at) and (v.get("to") is None or at <= v["to"]))

    p["fees"] = fees_at(at)
    for key in ("entries", "fallback"):
        p[key] = [
            {**e, **{k: None for k in ("rule", "classification", "authorization", "measurements", "notice", "reason")}, **pick(e["versions"])}
            if e.get("versions")
            else e
            for e in p[key]
        ]
    return p


def fees_at(at):
    date.fromisoformat(at)
    p = policy()
    return _fees_at(at, p["versionHash"], id(p))


@lru_cache(maxsize=128)
def _fees_at(at, version_hash, identity):
    p = policy()
    if not p.get("parameters"):
        return p["fees"]

    def pick(rows):
        return next(v for v in rows if (v.get("from") is None or v["from"] <= at) and (v.get("to") is None or at <= v["to"]))

    values = {k: pick(rows) for k, rows in p["parameters"].items()}
    return {
        **p["fees"],
        "penaltyPercent": values["penalty"]["percent"],
        "jailMinimumCents": values["jail"]["floorCents"],
        "jailPercent": values["jail"]["percent"],
        "crimeLabCents": values["crimeLab"]["cents"],
        "courtRates": [{"effectiveDate": values["court"].get("from") or "0001-01-01", "cents": values["court"]["cents"]}],
        "ccMaxCents": max(4800, values["court"]["cents"]),
    }
