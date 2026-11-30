"""Deposit amounts: measured bases, scheduled base cents by tier, court costs, and the penalty, jail and crime-lab assessments.

Names that tests substitute on citation_pricing are read through citation_pricing when each operation runs (the delegates
below and the `_citation_pricing().name` reads); citation_pricing re-exports every name defined here.
"""


def _citation_pricing():
    import citation_pricing

    return citation_pricing


def fees_at(*args, **kwargs):
    return _citation_pricing().fees_at(*args, **kwargs)


def ordinal(*args, **kwargs):
    return _citation_pricing().ordinal(*args, **kwargs)


def policy(*args, **kwargs):
    return _citation_pricing().policy(*args, **kwargs)


def ready(*args, **kwargs):
    return _citation_pricing().ready(*args, **kwargs)


def _base_measurements_valid(entry, kind, m):
    for f in entry.get("measurements", []):
        if kind == "tree-alternative" and f["key"] == "diameter" and m.get("removed") is False:
            continue
        value = m.get(f["key"])
        if f.get("boolean"):
            if not isinstance(value, bool):
                return False
        elif (
            isinstance(value, bool)
            or not isinstance(value, (int, float))
            or value < f.get("min", 0)
            or value > f.get("max", float("inf"))
            or f.get("whole")
            and value != int(value)
        ):
            return False
    return True


def _measured_base_cents(kind, rule, m):
    if kind == "per-inch":
        return m["diameter"] * rule["perInchCents"]
    if kind == "tree-alternative":
        return m["diameter"] * rule["perInchCents"] if m["removed"] else rule["offenseCents"]
    if kind == "tree-increment":
        return (
            rule["initialCents"]
            + min(m["diameter"], rule["threshold"]) * rule["firstInchCents"]
            + max(0, m["diameter"] - rule["threshold"]) * rule["laterInchCents"]
        )
    if kind == "building-duration":
        return rule["largeCents" if m["area"] >= rule["areaThreshold"] else "smallCents"][int(m["days"] >= rule["daysThreshold"])]
    if kind == "bands":
        for band in rule["bands"]:
            n = m[rule["field"]]
            if (n > band["min"] if band.get("minExclusive") else n >= band["min"]) and (
                "max" not in band or (n <= band["max"] if band.get("maxInclusive") else n < band["max"])
            ):
                return band["cents"]
    return None


def base_cents(entry, tier, measurements=None):
    if not ready(entry):
        return None
    rule = entry.get("rule")
    m = measurements or {}
    if not rule:
        return entry["tiers"][min(ordinal(tier), len(entry["tiers"])) - 1]["amountCents"]
    kind = rule["kind"]
    if kind == "tiers":
        return rule["amountsCents"][min(ordinal(tier), len(rule["amountsCents"])) - 1]
    if kind == "mandatory":
        return None
    if not _base_measurements_valid(entry, kind, m):
        return None
    return _measured_base_cents(kind, rule, m)


def court_cents(issued):
    return fees_at(issued)["courtRates"][-1]["cents"]


def assessment_cents(base, court, legacy=False, at=None):
    f = fees_at(at) if at else policy()["fees"]
    penalty = (base * f["penaltyPercent"] + 50) // 100
    jail = f["jailMinimumCents"] if legacy else max(f["jailMinimumCents"], (base * f["jailPercent"] + 50) // 100)
    return {
        "base": base,
        "penalty": penalty,
        "jail": jail,
        "crimeLab": f["crimeLabCents"],
        "court": court,
        "total": base + penalty + jail + f["crimeLabCents"] + court,
    }
