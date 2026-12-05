"""Case-file shape: the record, its events and document snapshots, and reading one case file from the share.

Names that retained tests substitute on case_store are reached through case_store when each check runs (the
delegates below and the `_store().name(...)` calls); case_store re-exports every function defined here.
"""

from json_numbers import finite_json
from store_files import safe_json_name
import case_integrity
import json
import re


def _store():
    import case_store

    return case_store


def case_number_key(*args, **kwargs):
    return _store().case_number_key(*args, **kwargs)


def digest(*args, **kwargs):
    return _store().digest(*args, **kwargs)


def read_plain_bytes(*args, **kwargs):
    return _store().read_plain_bytes(*args, **kwargs)


def _case_file_format(record, legacy):
    return (
        isinstance(record, dict) and record.get("format") == "madison-case-file" and record.get("schema") in ((2, 3, 4, 5) if legacy else (3, 4, 5))
    )


def _case_identity(case):
    return isinstance(case, dict) and not any(not isinstance(case.get(k), str) or not case[k].strip() for k in ("number", "id"))


def _event_and_inspector_lists(record, inspectors):
    return isinstance(record.get("events"), list) and isinstance(inspectors, list) and not any(not isinstance(x, dict) for x in inspectors)


def validate_case(record, legacy=False):
    if not _case_file_format(record, legacy):
        raise ValueError("Expected a schema-3 or schema-4 Madison case file; update all program files together")
    case = record.get("case")
    if not _case_identity(case):
        raise ValueError("Case number and identity are required")
    case_number_key(case["number"])
    inspectors = record.get("inspectors", [])
    if not _event_and_inspector_lists(record, inspectors):
        raise ValueError("Invalid event or inspector list")
    seen = set()
    for event in record["events"]:
        _require_valid_event(event, seen)
        if not legacy:
            _require_snapshot_shape(event)
    if not legacy and _unusable_identifier(record):
        raise ValueError(IDENTIFIER_ERROR)


SNAPSHOT_SHAPE_ERROR = "A document in this case has a damaged structure; reopen the case and try again"


def _require_snapshot_shape(event):
    """Refuse incoming document snapshots whose parts are not the shapes every validator reads.

    The browser always writes these parts as objects, lists and text. A request with another shape would otherwise
    fail deep inside a validator with a generic "could not confirm" error instead of a clear refusal, or be stored
    as a file the browser's own case-file check (caseFileFault) then refuses to open. Stored records are read with
    legacy=True and are not refused here."""
    payload = event.get("payload", {})
    if "reinspection" in payload and not isinstance(payload["reinspection"], dict):
        raise ValueError(SNAPSHOT_SHAPE_ERROR)
    if "expectedHead" in payload and not _list_of_text(payload["expectedHead"]):
        raise ValueError(SNAPSHOT_SHAPE_ERROR)
    snapshot = payload.get("snapshot", {})
    items, cits, frozen = snapshot.get("items"), snapshot.get("cits"), snapshot.get("frozen")
    if "cits" in snapshot and cits is None:
        raise ValueError(SNAPSHOT_SHAPE_ERROR)
    if not (_list_of_objects(items) and _map_of_objects(cits) and _frozen_shape(frozen) and _snapshot_scalars(snapshot)):
        raise ValueError(SNAPSHOT_SHAPE_ERROR)
    if event["type"].endswith(".issued") and "snapshot" in payload and not _issued_snapshot(snapshot):
        raise ValueError(SNAPSHOT_SHAPE_ERROR)


def _optional(value, kind):
    return value is None or (isinstance(value, kind) and not isinstance(value, bool))


def _list_of_text(value):
    return isinstance(value, list) and all(isinstance(v, str) for v in value)


SNAPSHOT_TEXT = ("id", "caseId", "type", "inspDate", "inspTime")
ITEM_TEXT = ("id", "srcItemId", "due")
CITATION_TEXT = ("num", "ord", "issued", "pricedOn", "scheduleEntryId")


def _version(snapshot):
    """A present authoring version is a whole number; validators compare it with `<` and default only a missing one."""
    value = snapshot.get("authoringVersion")
    return "authoringVersion" not in snapshot or (isinstance(value, int) and not isinstance(value, bool))


def _snapshot_scalars(snapshot):
    """The scalar fields validators compare, hash or use as keys have the types the browser writes."""
    if not all(_optional(snapshot.get(k), str) for k in SNAPSHOT_TEXT) or not _version(snapshot):
        return False
    group = snapshot.get("issuanceGroup")
    # A group that is not an object is refused by the issuance rules with their own message.
    if isinstance(group, dict) and not all(_optional(v, str) for v in group.values()):
        return False
    items = snapshot.get("items") or []
    cits = snapshot.get("cits") or {}
    return all(_optional(i.get(k), str) for i in items for k in ITEM_TEXT) and all(
        isinstance(c[k], str) for c in cits.values() for k in CITATION_TEXT if k in c
    )


def _issued_snapshot(snapshot):
    """An issued snapshot passes the browser's own check: identity, an item list of identified items with text
    ordinance lists, and a list-shaped frozen mailing address."""
    if not snapshot.get("id") or not snapshot.get("caseId") or not isinstance(snapshot.get("items"), list):
        return False
    if any(not i.get("id") or not _list_of_text(i.get("sections")) for i in snapshot["items"]):
        return False
    frozen = snapshot.get("frozen")
    if frozen is None and "frozen" in snapshot:
        return False
    case = frozen.get("case") if isinstance(frozen, dict) else None
    return not (isinstance(case, dict) and "ownerAddr" in case and not isinstance(case["ownerAddr"], list))


IDENTIFIER_ERROR = "This case carries an identifier the program cannot use; reopen the case and try again"
# The browser's ID_FIELDS and ID_OK (app/modules/case_file_rules.js): identifiers become HTML attributes and selectors.
ID_FIELDS = frozenset(
    (
        "id",
        "docId",
        "caseId",
        "reinspId",
        "sourceDocId",
        "fromDocId",
        "fromReinspId",
        "srcItemId",
        "inspectorId",
        "replaces",
        "eventId",
        "itemId",
        "targetId",
        "rootId",
        "baseEventId",
    )
)
ID_OK = re.compile(r"[A-Za-z0-9_-]{1,64}")


def _unusable_identifier(value, depth=0):
    """Mirror of the browser's badIds: a non-empty identifier field that is not a plain identifier, to the same depth."""
    if not isinstance(value, (dict, list)) or depth > 12:
        return False
    entries = value.items() if isinstance(value, dict) else ((None, v) for v in value)
    for key, v in entries:
        if isinstance(v, str):
            if key in ID_FIELDS and v != "" and not ID_OK.fullmatch(v):
                return True
        elif _unusable_identifier(v, depth + 1):
            return True
    return False


def _list_of_objects(items):
    return items is None or (isinstance(items, list) and all(isinstance(i, dict) for i in items))


def _map_of_objects(cits):
    return cits is None or (isinstance(cits, dict) and all(isinstance(c, dict) for c in cits.values()))


def _frozen_shape(frozen):
    return frozen is None or (
        isinstance(frozen, dict)
        and not ("case" in frozen and not isinstance(frozen["case"], dict))
        and not (frozen.get("inspector") is not None and not isinstance(frozen["inspector"], dict))
    )


def _require_valid_event(event, seen):
    if not isinstance(event, dict) or not isinstance(event.get("id"), str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", event["id"]):
        raise ValueError("Invalid event identity")
    if event["id"] in seen:
        raise ValueError("Duplicate event identity")
    seen.add(event["id"])
    if not isinstance(event.get("type"), str) or not event["type"].strip() or not isinstance(event.get("payload", {}), dict):
        raise ValueError("Invalid event")
    snapshot = event.get("payload", {}).get("snapshot", {})
    if not isinstance(snapshot, dict):
        raise ValueError("Invalid event")
    if event["type"].endswith(".issued"):
        if snapshot.get("draft"):
            raise ValueError("A working draft cannot be published to the shared record")


def remap(event, old_id, new_id):
    event = json.loads(json.dumps(event))
    payload = event.get("payload", {})
    for item in (payload, payload.get("snapshot", {}), payload.get("reinspection", {})):
        if item.get("caseId") == old_id:
            item["caseId"] = new_id
    return event


UNREADABLE_CASE = "This case file could not be read as a Madison case record. It has been left unchanged; ask an administrator to review it."


def case_json(raw):
    """A stored case file's JSON, read from its bytes. A UTF-8 byte-order mark (left by an editor that re-saved the file)
    is accepted wherever the file is read; nonfinite tokens and overflowing numbers are refused before browser transport."""
    return finite_json(raw, "Case file numbers must be finite")


def read_case(folder, name):
    target = _store().Path(folder) / safe_json_name(name)
    raw = read_plain_bytes(target)
    try:
        value = case_json(raw)
        if not isinstance(value, dict):
            raise ValueError("not a case record")
        integrity = case_integrity.verify_record(value, folder)
    except ValueError, RecursionError, TypeError, AttributeError, KeyError:
        raise ValueError(UNREADABLE_CASE) from None
    return {"ok": True, "file": value, "integrity": integrity, "revision": digest(raw), "name": target.name}
