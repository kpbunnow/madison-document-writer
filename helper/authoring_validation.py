"""Document authoring validation: issued citations (identity, calendar, deposit method and pricing), due-date spacing and owner mailing lines.

Names that retained tests substitute on case_store are reached through case_store when each check runs (the
delegates below and the `_store().name(...)` calls); case_store re-exports every function defined here.
"""

from citation_disposition import citation_only_item, validate_citation_only
from decimal import Decimal
from projection_values import JS_SPACE, S
from special_documents import SPECIAL_TYPES
import cash_validation
import citation_pricing
import datetime
import re


def _store():
    import case_store

    return case_store


def calendar_date(*args, **kwargs):
    return _store().calendar_date(*args, **kwargs)


def citation_number_key(*args, **kwargs):
    return _store().citation_number_key(*args, **kwargs)


def city_day(*args, **kwargs):
    return _store().city_day(*args, **kwargs)


def legacy_scheduled_citation_base(*args, **kwargs):
    return _store().legacy_scheduled_citation_base(*args, **kwargs)


def mailing_max_day(*args, **kwargs):
    return _store().mailing_max_day(*args, **kwargs)


def mailing_message(*args, **kwargs):
    return _store().mailing_message(*args, **kwargs)


def validate_special_fields(*args, **kwargs):
    return _store().validate_special_fields(*args, **kwargs)


def _validate_authoring_document(*, snap, check_date_window, at):
    items = snap["items"]
    validate_citation_only(snap, snap.get("frozen", {}).get("case", {}))
    live = [i for i in items if not i.get("done") and (not i.get("withdrawn")) and not citation_only_item(i)]
    if snap.get("type") in ("notice", "extension", "citation") and len({i.get("due") for i in live if i.get("due")}) > 3:
        raise ValueError("A notice may have no more than three distinct outstanding due dates")
    # A library entry may appear on a notice more than once (owner direction 2026-11-10); each copy is its own item.
    if not calendar_date(snap.get("mailed")) or not (snap.get("inspDate") or snap.get("frozen", {}).get("case", {}).get("date", "")) <= snap[
        "mailed"
    ] <= (mailing_max_day(snap.get("type"), at) if check_date_window else "9999-12-31"):
        raise ValueError(mailing_message(snap.get("type")))
    return items


def _validate_citation_court(*, check_date_window, snap):
    if check_date_window and snap.get("authoringVersion", 0) >= 9:
        court = snap.get("frozen", {}).get("court", {})
        if court.get("room") != "RM#203," or court.get("caseNumberLabel") != citation_pricing.policy().get(
            "mc2000CaseNumberLabel", "Building Inspection Case Number"
        ):
            raise ValueError("New citations must use the configured R33 court room and case-number label")


def _citation_amount(value):
    if isinstance(value, bool) or not re.fullmatch("(?:0|[1-9][0-9]*)(?:\\.[0-9]{1,2})?", str(value)):
        raise ValueError("Citation money values must be nonnegative amounts with at most two decimal places")
    return Decimal(str(value))


def _validate_citation_identity(*, item, snap, numbers):
    if item.get("done"):
        raise ValueError("Corrected violations cannot be cited")
    c = snap.get("cits", {}).get(item["id"], {})
    if any((not str(c.get(k, "")).strip() for k in ("num", "ord", "desc", "deptId"))):
        raise ValueError("Complete the citation number, ordinance, description and officer ID")
    if snap.get("authoringVersion", 0) >= 5:
        if not (
            citation_pricing.canonical_ordinance(c["ord"])
            if snap.get("authoringVersion", 0) >= 6
            else re.fullmatch("(?:[0-9]+\\.[0-9]+|SPS ?[0-9]+\\.[0-9]+)(?:\\([A-Za-z0-9]+\\))*", str(c["ord"]))
        ):
            raise ValueError("Enter one complete citation ordinance, not a list of sections")
        if any((re.search("\\(\\s*\\)", str(c.get(k, ""))) for k in ("desc", "comment", "statute", "deptId"))):
            raise ValueError("Complete the placeholder details in each citation")
    if not re.fullmatch("[A-Za-z0-9-]+", c["num"]):
        raise ValueError("The citation number has invalid characters")
    numbers.append(c["num"])
    return c


def _citation_dates_consistent(*, issued, court, observed, snap, initial, check_date_window, at):
    """Valid dates, issued on the action or mailing day, in violation-issue-court order and not issued in the future."""
    return not (
        not all((calendar_date(x) for x in (issued, court, observed)))
        or issued != (snap.get("revision", {}).get("actionDate") or snap.get("mailed"))
        or (not initial <= observed <= issued < court)
        or (check_date_window and issued > city_day(at).isoformat())
    )


def _stale_weeds_charge(snap, c):
    return (
        snap.get("authoringVersion", 0) >= 6
        and citation_pricing.canonical_ordinance(c["ord"]) == "27.05(2)(s)"
        and re.search("noxious\\s+weeds", c["desc"], re.I)
    )


def _validate_citation_calendar(*, issued, court, observed, snap, initial, check_date_window, at, c, visit_time):
    if not _citation_dates_consistent(
        issued=issued, court=court, observed=observed, snap=snap, initial=initial, check_date_window=check_date_window, at=at
    ):
        raise ValueError("Citation violation, issue, mailing and court dates are inconsistent")
    if any((not re.fullmatch("(?:[01]\\d|2[0-3]):[0-5]\\d", str(t or "")) for t in (c.get("courtTime"), c.get("violTime") or visit_time))):
        raise ValueError("A citation needs valid court and violation times")
    if _stale_weeds_charge(snap, c):
        raise ValueError("The stale weeds description cannot be charged under Removal of Debris, 27.05(2)(s)")


def _validate_citation_method(*, c):
    if c.get("reconfirmDeposit") or c.get("depositEditInvalid"):
        raise ValueError("Re-confirm deposit before issuance")
    mode = c.get("depositMode", "schedule")
    if mode not in ("schedule", "base", "total"):
        raise ValueError("Invalid deposit method")
    if mode != "schedule" and len(str(c.get("depositSource", "")).strip()) < 10:
        raise ValueError("A manual deposit requires its approved source or reason")
    return mode


def _retains_citation_deposit(*, original, item, c):
    retained = (original or {}).get("cits", {}).get(item["id"])
    return (
        retained
        and citation_pricing.canonical_ordinance(retained["ord"]) == citation_pricing.canonical_ordinance(c["ord"])
        and all(
            (
                retained.get(k) == c.get(k)
                for k in (
                    "base",
                    "cc",
                    "amount",
                    "depositMode",
                    "tier",
                    "scheduleEntryId",
                    "assessments",
                    "pricedOn",
                    "policyVersionHash",
                    "depositSource",
                    "measurements",
                    "mandatoryAppearance",
                    "overrideBasis",
                )
            )
        )
    )


def _validate_citation_policy(*, observed, issued, snap, c, check_date_window, mode):
    expected_priced_on = observed if citation_pricing.policy().get("pricingDateBasis") == "violation" else issued
    if snap.get("authoringVersion", 0) >= 7 and (
        c.get("pricedOn") != expected_priced_on
        or not calendar_date(c.get("pricedOn"))
        or (not re.fullmatch("[0-9a-f]{64}", str(c.get("policyVersionHash", ""))))
        or (check_date_window and c.get("policyVersionHash") != citation_pricing.policy()["versionHash"])
    ):
        raise ValueError("Citation pricing date and policy version must be recorded and current")
    if snap.get("authoringVersion", 0) >= 6 and mode == "total" and (c.get("assessments") is not None):
        raise ValueError("An approved total must not retain a calculated assessment breakdown")


def _validate_mandatory_citation(*, c, item, issued):
    entry = citation_pricing.resolve(c["ord"], citation_pricing.item_key(item), c.get("scheduleEntryId", ""), at=c.get("pricedOn") or issued)
    if not entry or (entry.get("rule") or {}).get("kind") != "mandatory" or c.get("amount") not in ("", None):
        raise ValueError("Mandatory appearance permits no deposit")


def _validate_cash_citation(*, amount, c, mode, check_date_window, snap, issued, item):
    return cash_validation.validate_cash_citation(
        amount=amount,
        c=c,
        mode=mode,
        check_date_window=check_date_window,
        snap=snap,
        issued=issued,
        item=item,
        pricing=citation_pricing,
        legacy_base=legacy_scheduled_citation_base,
    )


def _outstanding_by_due(items):
    by_date = {}
    for item in items:
        if not item.get("done") and not item.get("withdrawn") and calendar_date(item.get("due")):
            by_date.setdefault(item["due"], []).append(item)
    return by_date


def _validate_due_spacing(*, snap, items, original):
    """Distinct outstanding due dates on a new notice, extension or citation are at least seven days apart. A correction
    may keep a pair of dates it already had; any date it changes must respect the spacing."""
    if snap.get("type") not in ("notice", "extension", "citation") or _is_snow(snap):
        return
    kept = {i.get("id"): i.get("due") for i in (original or {}).get("items", [])}
    by_date = _outstanding_by_due(items)
    dates = sorted(by_date)
    for earlier, later in zip(dates, dates[1:]):
        if (datetime.date.fromisoformat(later) - datetime.date.fromisoformat(earlier)).days >= 7:
            continue
        pair = by_date[earlier] + by_date[later]
        if original is not None and all(kept.get(i.get("id")) == i.get("due") for i in pair):
            continue
        raise ValueError("Keep distinct due dates at least seven days apart")


def _is_snow(snap):
    import snow_rules

    return snow_rules.is_snow(snap)


def _owner_copy_expected(case):
    address = [str(line or "").strip(JS_SPACE) for line in case.get("ownerAddr", []) if str(line or "").strip(JS_SPACE)]

    def key(line):
        return re.sub(S + "+", " ", line).upper()

    clean = [line for n, line in enumerate(address) if not n or key(line) != key(address[n - 1])]
    return [line for line in [str(case.get("owner") or "").strip(JS_SPACE), *clean] if line]


def _validate_owner_copy_lines(snap):
    """Optional frozen owner CC fact: only adjacent duplicate address lines can be removed. Old snapshots omit it."""
    frozen = snap.get("frozen", {})
    if "ownerCopyLines" not in frozen:
        return
    case = frozen.get("case", {})
    if not isinstance(case.get("ownerAddr"), list):
        raise ValueError("Frozen owner copy lines require the property owner's mailing address lines")
    copies = case.get("ccList") if isinstance(case.get("ccList"), list) else []
    active = case.get("caseType") != "snow-10.28" and any(isinstance(c, dict) and c.get("kind") == "Violator" for c in copies)
    expected = _owner_copy_expected(case)
    if not active or case.get("copyOwner") is False or not expected or frozen["ownerCopyLines"] != expected:
        raise ValueError("Frozen owner copy lines must match the property owner's mailing address")


_STREET_LINE = re.compile(r"^([0-9]|PO BOX\b)", re.ASCII)
_NUMBERED_UNIT = re.compile(r"^[0-9]+(?:ST|ND|RD|TH)?" + S + r"+(?:FLOOR|FL|FLR|UNIT|APT|APARTMENT|SUITE|STE|ROOM|RM)\b", re.ASCII)


def _clean_owner_address(lines, *, preserve_numbered_units=True):
    """Mirror of cleanOwnerAddress (app/modules/mailing_rules.js): a line repeating the line before it, or a street or PO
    Box line repeating anywhere, prints once. Keys ignore case, spacing, periods and commas."""
    kept, streets, previous = [], set(), ""
    for line in lines:
        line = str(line or "").strip(JS_SPACE)
        key = re.sub(r"^P ?O ?BOX\b", "PO BOX", re.sub(S + "+", " ", re.sub(r"[.,]", " ", line)).strip(JS_SPACE).upper(), flags=re.ASCII)
        street = _STREET_LINE.match(key) and (not preserve_numbered_units or not _NUMBERED_UNIT.match(key))
        repeated = not key or key == previous or (street and key in streets)
        previous = key or previous
        if street:
            streets.add(key)
        if not repeated:
            kept.append(line)
    return kept


def _nonblank(lines):
    return [line for line in lines if line]


def _allowed_owner_lines(case, raw):
    owner = str(case.get("owner") or "").strip(JS_SPACE)
    expected = _nonblank([owner, *_clean_owner_address(raw)])
    original = _nonblank(str(x or "").strip(JS_SPACE) for x in [owner, *raw])
    # Already issued snapshots retain the previous derived lines, even where it mistook a numbered floor/unit for
    # a street. Accept only that exact legacy projection or the corrected projection, never arbitrary omissions.
    legacy = _nonblank([owner, *_clean_owner_address(raw, preserve_numbered_units=False)])
    return [lines for lines in (expected, legacy) if lines and lines != original]


def _validate_owner_mailing_lines(snap):
    """Optional frozen owner lines with a repeated report line removed. Old snapshots and unchanged owners omit it."""
    frozen = snap.get("frozen", {})
    if "ownerMailingLines" not in frozen:
        return
    case = frozen.get("case", {})
    raw = case.get("ownerAddr")
    if not isinstance(raw, list):
        raise ValueError("Frozen owner mailing lines require the property owner's mailing address lines")
    if frozen["ownerMailingLines"] not in _allowed_owner_lines(case, raw):
        raise ValueError("Frozen owner mailing lines must match the property owner's mailing address")


def _validate_authored_citation(*, item, snap, numbers, at, check_date_window, original, inspected, initial, visit_time):
    c = _validate_citation_identity(item=item, snap=snap, numbers=numbers)
    issued, court = (c.get("issued"), c.get("courtDate"))
    observed = c.get("violDate") or inspected
    _store()._validate_citation_calendar(
        issued=issued,
        court=court,
        observed=observed,
        snap=snap,
        initial=initial,
        check_date_window=check_date_window,
        at=at,
        c=c,
        visit_time=visit_time,
    )
    mode = _validate_citation_method(c=c)
    if _retains_citation_deposit(original=original, item=item, c=c):
        return
    _store()._validate_citation_policy(observed=observed, issued=issued, snap=snap, c=c, check_date_window=check_date_window, mode=mode)
    if snap.get("authoringVersion", 0) >= 8 and c.get("mandatoryAppearance"):
        _validate_mandatory_citation(c=c, item=item, issued=issued)
        return
    _store()._validate_cash_citation(
        amount=_citation_amount, c=c, mode=mode, check_date_window=check_date_window, snap=snap, issued=issued, item=item
    )


def _validate_distinct_citations(numbers, items, check_date_window):
    distinct = {citation_number_key(n) for n in numbers} if check_date_window else set(numbers)
    if len(numbers) != len(distinct) or (not numbers and any((not i.get("withdrawn") for i in items))):
        raise ValueError("Select citations with distinct citation numbers")


def validate_authoring(snap, at=None, check_date_window=True, original=None):
    """New R4 writes only; historical records retain their original evidence."""
    items = _validate_authoring_document(snap=snap, check_date_window=check_date_window, at=at)
    _validate_owner_copy_lines(snap)
    _validate_owner_mailing_lines(snap)
    if check_date_window:
        _validate_due_spacing(snap=snap, items=items, original=original)
    if snap.get("type") in SPECIAL_TYPES:
        validate_special_fields(snap, at, check_date_window)
    if snap.get("type") != "citation":
        return
    _validate_citation_court(check_date_window=check_date_window, snap=snap)
    numbers = []
    initial = snap.get("frozen", {}).get("case", {}).get("date", "")
    inspected = snap.get("inspDate") or initial
    visit_time = snap.get("inspTime") or snap.get("frozen", {}).get("case", {}).get("time", "")
    for item in items:
        if not item.get("cite") or item.get("withdrawn"):
            continue
        _validate_authored_citation(
            item=item,
            snap=snap,
            numbers=numbers,
            at=at,
            check_date_window=check_date_window,
            original=original,
            inspected=inspected,
            initial=initial,
            visit_time=visit_time,
        )
    _validate_distinct_citations(numbers, items, check_date_window)
