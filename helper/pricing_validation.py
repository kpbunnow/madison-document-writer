"""Validation of issued citation pricing: snow pricing, retained bases on corrections, schedule row and site-match selection, calculated and override deposits, and scheduled tiers.

Names that tests substitute on citation_pricing are read through citation_pricing when each operation runs (the delegates
below and the `_citation_pricing().name` reads); citation_pricing re-exports every name defined here.
"""

import re


def _citation_pricing():
    import citation_pricing

    return citation_pricing


def base_cents(*args, **kwargs):
    return _citation_pricing().base_cents(*args, **kwargs)


def canonical_ordinance(*args, **kwargs):
    return _citation_pricing().canonical_ordinance(*args, **kwargs)


def cents(*args, **kwargs):
    return _citation_pricing().cents(*args, **kwargs)


def defendant_key(*args, **kwargs):
    return _citation_pricing().defendant_key(*args, **kwargs)


def item_key(*args, **kwargs):
    return _citation_pricing().item_key(*args, **kwargs)


def ordinal(*args, **kwargs):
    return _citation_pricing().ordinal(*args, **kwargs)


def policy_at(*args, **kwargs):
    return _citation_pricing().policy_at(*args, **kwargs)


def prior_offenses(*args, **kwargs):
    return _citation_pricing().prior_offenses(*args, **kwargs)


def ready(*args, **kwargs):
    return _citation_pricing().ready(*args, **kwargs)


def resolve(*args, **kwargs):
    return _citation_pricing().resolve(*args, **kwargs)


def same_site(*args, **kwargs):
    return _citation_pricing().same_site(*args, **kwargs)


def site_basis(*args, **kwargs):
    return _citation_pricing().site_basis(*args, **kwargs)


def tier_label(*args, **kwargs):
    return _citation_pricing().tier_label(*args, **kwargs)


def _validate_snow_pricing(*, snap, history, case, original):
    if snap.get("authoringVersion", 0) >= 9 and snap.get("caseType") == "snow-10.28" and original is None:
        identity = str(snap.get("inspDate")) + "T" + str(snap.get("inspTime"))
        for record in history:
            other = record["document"]
            if (
                same_site(record["case"], case)
                and str(other.get("inspDate") or record["case"].get("date")) + "T" + str(other.get("inspTime") or record["case"].get("time", ""))
                == identity
                and any(canonical_ordinance(c.get("ord")) == "10.28" for c in other.get("cits", {}).values())
            ):
                raise ValueError("This snow inspection at the property already has a citation")


def _retains_pricing_basis(*, snap, item, cit, charge, original):
    old = (original or {}).get("cits", {}).get(item["id"])
    unchanged = old and charge == canonical_ordinance(old["ord"])
    if unchanged and all(
        cit.get(k) == old.get(k)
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
    ):
        return True
    if unchanged and not (
        snap.get("authoringVersion", 0) >= 9
        and cit.get("overrideBasis")
        and _citation_pricing().shared_validate_basis(
            cit,
            snap,
            canonical_ordinance=_citation_pricing().canonical_ordinance,
            cents=_citation_pricing().cents,
            ordinal=_citation_pricing().ordinal,
        )
    ):
        raise ValueError("An unchanged charge retains the original citation deposit and pricing basis")
    return False


def _validate_building_size_row(*, snap, cit, charge, entry):
    if snap.get("authoringVersion", 0) >= 9 and entry and (entry.get("rule") or {}).get("kind") == "building-duration":
        area = (cit.get("measurements") or {}).get("area")
        selected = next(
            (
                e
                for e in policy_at(cit.get("pricedOn") or cit.get("issued"))["entries"]
                if e["ordinance"] == charge and e.get("sizeBand") == ("large" if isinstance(area, (int, float)) and area >= 100000 else "small")
            ),
            None,
        )
        if not selected or cit.get("scheduleEntryId") != selected["id"]:
            raise ValueError("Floor area must select the matching building-size schedule row")


def _site_window(entry):
    return entry.get("window") == "site" or (isinstance(entry.get("window"), dict) and entry["window"].get("kind") == "site-season")


def _validate_pricing_selection(*, snap, item, cit, charge, case):
    sections = [canonical_ordinance(s) for s in item.get("sections", [])]
    if cit.get("preparedSections") is not None and charge not in sections and len(str(cit.get("differentChargeSource", "")).strip()) < 10:
        raise ValueError("Citation charge differs from the current item; record approved confirmation")
    entry = resolve(charge, item_key(item), cit.get("scheduleEntryId", ""), at=cit.get("pricedOn") or cit.get("issued"))
    _validate_building_size_row(snap=snap, cit=cit, charge=charge, entry=entry)
    if snap.get("authoringVersion", 0) >= 10 and entry and _site_window(entry) and cit.get("siteMatch") != site_basis(case):
        raise ValueError("Citation must record how prior citations at this property were matched")
    return entry


def _validate_calculated_deposit_mode(*, snap, cit, entry, mode):
    if (
        snap.get("authoringVersion", 0) >= 8
        and mode != "schedule"
        and not (
            snap.get("authoringVersion", 0) >= 9
            and cit.get("overrideBasis")
            and _citation_pricing().shared_validate_basis(
                cit,
                snap,
                canonical_ordinance=_citation_pricing().canonical_ordinance,
                cents=_citation_pricing().cents,
                ordinal=_citation_pricing().ordinal,
            )
        )
        and ready(entry)
        and ((entry.get("rule") or {}).get("kind") == "mandatory" or base_cents(entry, cit.get("tier"), cit.get("measurements")) is not None)
    ):
        raise ValueError("This charge has a calculated deposit. Use Scheduled deposit.")


def _validate_pricing_override_history(*, cit, mode, entry, case, observed, history, staged):
    if cit.get("overrideBasis") and mode != "schedule" and entry:
        counted = prior_offenses(entry, case, observed, history, staged)
        if cit["overrideBasis"].get("approvedTier") != len(counted) + 1:
            raise ValueError("Citation history changed since administrator override; review it again")


def _scheduled_pricing_tier(*, cit, counted):
    expected_tier = len(counted) + 1
    if str(cit.get("tier")) != tier_label(ordinal(cit.get("tier"))):
        raise ValueError("Scheduled offense tier must use the computed ordinal label")
    source = str(cit.get("tierOverrideSource", "")).strip()
    if cit.get("tierOverride") not in (None, "") and len(source) < 10:
        raise ValueError("Approved tier override requires a recorded source")
    if len(source) >= 10:
        if not re.fullmatch(r"[1-9][0-9]*", str(cit.get("tierOverride", ""))):
            raise ValueError("An approved offense tier must be a positive whole number")
        expected_tier = int(cit["tierOverride"])
    return expected_tier


def _validate_scheduled_deposit(*, entry, cit, case, observed, history, staged):
    if not ready(entry):
        raise ValueError("Stale or unverified charge: use an approved manual deposit with its source")
    if (entry.get("rule") or {}).get("kind") == "mandatory":
        if not cit.get("mandatoryAppearance") or cit.get("amount") not in ("", None):
            raise ValueError("Mandatory appearance permits no deposit")
        return True
    if (
        entry["window"] != "site"
        and not (isinstance(entry["window"], dict) and entry["window"].get("kind") == "site-season")
        and not defendant_key(case)
    ):
        raise ValueError(("Scheduled pricing requires the respondent name and usable mailing address, or an approved manual basis"))
    counted = prior_offenses(entry, case, observed, history, staged)
    expected_tier = _scheduled_pricing_tier(cit=cit, counted=counted)
    from decimal import Decimal

    if ordinal(cit.get("tier")) != expected_tier or int(Decimal(str(cit.get("base"))) * 100) != base_cents(
        entry, expected_tier, cit.get("measurements")
    ):
        raise ValueError("Scheduled deposit expected tier " + tier_label(expected_tier) + "; review counted citations and base")
    return False


def validate_pricing(snap, history, original=None):
    case, staged = snap.get("frozen", {}).get("case", {}), []
    _validate_snow_pricing(snap=snap, history=history, case=case, original=original)
    for item in snap.get("items", []):
        if not item.get("cite") or item.get("withdrawn"):
            continue
        cit = snap["cits"][item["id"]]
        charge = canonical_ordinance(cit["ord"])
        if _retains_pricing_basis(snap=snap, item=item, cit=cit, charge=charge, original=original):
            continue
        entry = _validate_pricing_selection(snap=snap, item=item, cit=cit, charge=charge, case=case)
        observed = cit.get("violDate") or snap.get("inspDate") or case.get("date")
        mode = cit.get("depositMode", "schedule")
        _validate_calculated_deposit_mode(snap=snap, cit=cit, entry=entry, mode=mode)
        _validate_pricing_override_history(cit=cit, mode=mode, entry=entry, case=case, observed=observed, history=history, staged=staged)
        if mode == "schedule":
            if _validate_scheduled_deposit(entry=entry, cit=cit, case=case, observed=observed, history=history, staged=staged):
                continue
        if entry:
            staged.append({"entryId": entry["id"], "number": cit["num"], "date": observed, "caseNumber": case.get("number")})
