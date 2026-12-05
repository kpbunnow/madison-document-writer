"""Shared citation history: effective citations on every shared case, reserved citation numbers and the refusal shown when the history is incomplete.

Names that retained tests substitute on case_store are reached through case_store when each check runs (the
delegates below and the `_store().name(...)` calls); case_store re-exports every function defined here.
"""

from plain_files import LINKED_MESSAGE, is_plain_file
from runtime_paths import resource
import case_integrity
import cash_validation
import json


def _store():
    import case_store

    return case_store


def case_json(*args, **kwargs):
    return _store().case_json(*args, **kwargs)


def case_number_key(*args, **kwargs):
    return _store().case_number_key(*args, **kwargs)


def event_order(*args, **kwargs):
    return _store().event_order(*args, **kwargs)


def read_plain_bytes(*args, **kwargs):
    return _store().read_plain_bytes(*args, **kwargs)


def record_event(*args, **kwargs):
    return _store().record_event(*args, **kwargs)


def validate_case(*args, **kwargs):
    return _store().validate_case(*args, **kwargs)


def legacy_scheduled_citation_base(ordinance, tier):
    policy = json.loads(resource("citation_policy.json").read_text(encoding="utf-8"))
    return cash_validation.legacy_scheduled_base(policy, ordinance, tier)


def citation_number_key(number):
    """A citation number as it is compared: letter case is ignored, so B2000000001 and b2000000001 are one printed
    citation. Stored numbers are never rewritten; already-issued records keep the exact comparison they were saved with."""
    return str(number).upper()


def _reserved_citation_numbers(snap):
    citations = snap.get("cits") or {}
    items = snap.get("items")
    if isinstance(items, list):
        citations = {i.get("id"): citations.get(i.get("id")) for i in items}
    # Existing items (including withdrawn/deselected ones) retain their reservations. Only orphaned fields are ignored.
    return [c.get("num") for c in citations.values() if isinstance(c, dict) and c.get("num")]


def _new_citation_snapshots(record, historical_ids):
    """Citation snapshots this save issues: issued events not already in the shared history."""
    for event in record.get("events", []):
        if event.get("id") in historical_ids or not str(event.get("type", "")).endswith(".issued"):
            continue
        snap = (event.get("payload") or {}).get("snapshot") or {}
        if snap.get("type") == "citation":
            yield snap


def _cited_numbers(snap):
    for item in snap.get("items", []):
        number = (snap.get("cits", {}).get(item.get("id")) or {}).get("num") if item.get("cite") and not item.get("withdrawn") else None
        if number:
            yield number


def _refuse_reused_citation_numbers(record, historical_ids, cross_case_history):
    """A new citation's number may not already be in force on another shared case.

    Distinct numbers within one case are checked with the case's own history; this covers the rest of the share. The
    cross-case history is read (under the citation-pricing lock) whenever a save adds a priced citation, so two PCs
    issuing the same number at once cannot both succeed."""
    used = {}
    for entry in cross_case_history:
        for number in _reserved_citation_numbers(entry["document"]):
            used.setdefault(citation_number_key(number), (entry.get("case") or {}).get("number", ""))
    for snap in _new_citation_snapshots(record, historical_ids):
        for number in _cited_numbers(snap):
            if citation_number_key(number) in used:
                raise ValueError(
                    "Citation number %s is already in use on case %s. Enter the next unused citation number."
                    % (number, used[citation_number_key(number)])
                )


def _append_effective_citations(value, history):
    docs, excluded = {}, set()
    for event in sorted(value.get("events", []), key=event_order):
        payload = event.get("payload", {})
        snap = payload.get("snapshot")
        if record_event(event) and snap:
            docs[snap["id"]] = snap
            if payload.get("replaces"):
                excluded.add(payload["replaces"])
        if event["type"] == "document.voided":
            excluded.add(payload.get("docId"))
    for identity, snap in docs.items():
        if identity not in excluded and snap.get("type") == "citation":
            history.append({"case": snap.get("frozen", {}).get("case", value["case"]), "document": snap})


def citation_history(folder, exclude_number=""):
    """Read all effective citation snapshots, without altering local projections.

    Atomic replacement gives complete per-file reads. A corrupt/duplicate case
    blocks the request; incomplete history must never suggest a first offense.
    Publication serializes R30 citation writes before this read.
    """
    root = _store().Path(folder)
    if not root.is_dir():
        raise OSError("The shared case folder is unavailable")
    context = case_integrity.VerificationContext(root)
    history, numbers = [], {}
    entries = sorted(root.glob("*.json"))
    for path in entries:
        if path.name.startswith("_"):
            continue
        number = None
        try:
            # A link in place of a case file would otherwise be left out of the history without a word.
            if not is_plain_file(path):
                raise ValueError(LINKED_MESSAGE)
            value = case_json(read_plain_bytes(path))
            validate_case(value, legacy=True)
            case_integrity.require_valid(value, folder, context)
            number = case_number_key(value["case"]["number"])
            if number in numbers:
                raise ValueError("Duplicate shared case prevents complete citation history review")
        except Exception as error:
            # The refusal is unchanged; the file it concerns is named for the person who has to review it.
            error.case_file, error.same_number_as = path.name, numbers.get(number) if number is not None else None
            raise
        numbers[number] = path.name
        if number == exclude_number:
            continue
        _append_effective_citations(value, history)
    return {"ok": True, "history": history}


def history_refusal(error):
    """What a person is told when citation history is incomplete: the case file to review, and why."""
    name = getattr(error, "case_file", "")
    if not name:
        return "Shared citation history is incomplete. Resolve unreadable or duplicate case records."
    if getattr(error, "same_number_as", None):
        why = "has the same case number as \u201c%s\u201d" % error.same_number_as
    elif str(error) == LINKED_MESSAGE:
        why = "is a link or not a regular file"
    elif str(error).startswith(("This record was changed outside the program", "Integrity record removed")):
        why = "did not verify (" + str(error).split(" \u2014 ")[0] + ")"
    else:
        why = "could not be read as a Madison case record"
    return HISTORY_INCOMPLETE % (name, why)


HISTORY_INCOMPLETE = (
    "Shared citation history is incomplete: the case file \u201c%s\u201d %s. New citations cannot be priced until an administrator reviews it."
)
