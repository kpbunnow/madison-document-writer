"""Division catalog review history: the review record's shape, reading it, and recording a reviewed or retired entry under the catalog lock.

Names that tests substitute on server are read through server when each operation runs (the delegates
below and the `_server().name` reads); server re-exports every name defined here.
"""

from datetime import timezone
from json_numbers import finite_json
import json
import re, uuid


def _server():
    import server

    return server


def resource(*args, **kwargs):
    return _server().resource(*args, **kwargs)


def share_root(*args, **kwargs):
    return _server().share_root(*args, **kwargs)


def catalog_path():
    return share_root() / "Catalog Review" / "reviews.json"


def _catalog_event_text(event):
    """Every text field is a string, and all but the wording are non-blank."""
    return all(isinstance(event.get(k), str) for k in ("id", "key", "at", "reviewer", "wording", "source")) and all(
        event[k].strip() for k in ("id", "key", "at", "reviewer", "source")
    )


def _catalog_event_terms(event):
    """A positive version, a known status, string ordinances and an optional string replacement."""
    return (
        type(event.get("version")) is int
        and event["version"] > 0
        and event.get("status") in ("approved", "retired")
        and isinstance(event.get("ordinances"), list)
        and all(isinstance(x, str) for x in event["ordinances"])
        and ("replaces" not in event or isinstance(event["replaces"], str))
    )


def _catalog_event_shape(event):
    """The retained review fields consumed by the Writer; retirement may keep empty wording/ordinances."""
    return (
        isinstance(event, dict)
        and _catalog_event_text(event)
        and _catalog_event_terms(event)
        and (event["status"] != "approved" or bool(event["wording"].strip() and event["ordinances"]))
    )


def catalog_events():
    path = _server().catalog_path()
    if share_root() != _server().HERE and not share_root().is_dir():
        raise OSError("Shared catalog storage is unavailable")
    if not path.exists():
        return []
    try:
        value = finite_json(path.read_text(encoding="utf-8"), "Catalog review numbers must be finite")
    except ValueError, RecursionError:
        raise ValueError("Catalog review record is unreadable") from None
    if (
        not isinstance(value, dict)
        or value.get("format") != "madison-catalog-review"
        or not isinstance(value.get("events"), list)
        or not all(_catalog_event_shape(e) for e in value["events"])
    ):
        raise ValueError("Catalog review record is unreadable")
    return value["events"]


def _validated_catalog_review_request(data):
    if set(data) not in (
        {"key", "status", "reviewer", "wording", "ordinances", "source", "replaces"},
        {"key", "status", "reviewer", "wording", "ordinances", "source", "replaces", "expectedVersion"},
    ):
        raise ValueError("Invalid catalog review request")
    key, status = data["key"], data["status"]
    if not isinstance(key, str) or not re.fullmatch(r'\["[A-Za-z0-9_]+","[A-Za-z0-9_]+",[0-9]+\]', key) or status not in ("approved", "retired"):
        raise ValueError("Invalid catalog identity or status")
    if data["replaces"] and (not re.fullmatch(r'\["[A-Za-z0-9_]+","[A-Za-z0-9_]+",[0-9]+\]', data["replaces"]) or data["replaces"] == key):
        raise ValueError("Invalid replacement relationship")
    manifest = json.loads((resource("catalog_manifest.json")).read_text(encoding="utf-8"))
    if (
        manifest.get("format") != "madison-catalog-manifest"
        or key not in manifest.get("items", {})
        or data["replaces"]
        and data["replaces"] not in manifest["items"]
    ):
        raise ValueError("Catalog key or replacement is not in the bundled catalog")
    _validate_catalog_review_fields(data, status)
    return key, status


def _validate_catalog_review_fields(data, status):
    if not isinstance(data["ordinances"], list) or not all(isinstance(s, str) and 1 <= len(s.strip()) <= 100 for s in data["ordinances"]):
        raise ValueError("Invalid ordinance references")
    if any(not isinstance(data[n], str) or len(data[n].strip()) > 5000 for n in ("reviewer", "wording", "source", "replaces")):
        raise ValueError("Invalid catalog review fields")
    if not data["reviewer"].strip() or not data["source"].strip() or status == "approved" and (not data["wording"].strip() or not data["ordinances"]):
        raise ValueError("Reviewer, source, approved wording and ordinance references are required")


def catalog_review(data):
    key, status = _validated_catalog_review_request(data)
    path = _server().catalog_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    with _server().file_lock(path.parent, "catalog-review"):
        events = _server().catalog_events()
        version = 1 + max((e.get("version", 0) for e in events if e.get("key") == key), default=0)
        if "expectedVersion" in data and data["expectedVersion"] != version - 1:
            raise ValueError("Catalog entry changed since this review form opened; compare versions before saving")
        if data["replaces"]:
            current = {e["key"]: e for e in events}
            chain = {x: e.get("replaces") for x, e in current.items() if e.get("status") == "approved"}
            chain[key] = data["replaces"]
            seen = {key}
            node = data["replaces"]
            while node:
                if node in seen:
                    raise ValueError("Catalog replacement relationship has a cycle")
                seen.add(node)
                node = chain.get(node)
        event = {
            "id": str(uuid.uuid4()),
            "key": key,
            "status": status,
            "version": version,
            "at": _server().datetime.now(timezone.utc).isoformat(),
            **{k: v for k, v in data.items() if k != "expectedVersion"},
        }
        events.append(event)
        _server().atomic_write(
            path, json.dumps({"format": "madison-catalog-review", "version": 1, "events": events}, ensure_ascii=False, indent=2).encode("utf-8")
        )
    return {"ok": True, "event": event, "events": events}
