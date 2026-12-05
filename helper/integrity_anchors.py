"""Daily integrity anchors: writing today's anchor, checking it, anchoring after a save, and anchor health for diagnostics.

Names that tests substitute on case_integrity are read through case_integrity when each operation runs (the delegates
below and the `_case_integrity().name` reads); case_integrity re-exports every name defined here.
"""

from datetime import datetime, timezone
from pathlib import Path
from plain_files import plain_json_files, read_plain_bytes
import json
import time


def _case_integrity():
    import case_integrity

    return case_integrity


def canonical(*args, **kwargs):
    return _case_integrity().canonical(*args, **kwargs)


def carry_forward(*args, **kwargs):
    return _case_integrity().carry_forward(*args, **kwargs)


def hash_bytes(*args, **kwargs):
    return _case_integrity().hash_bytes(*args, **kwargs)


def protected_folder(*args, **kwargs):
    return _case_integrity().protected_folder(*args, **kwargs)


def registry(*args, **kwargs):
    return _case_integrity().registry(*args, **kwargs)


def require_valid(*args, **kwargs):
    return _case_integrity().require_valid(*args, **kwargs)


def stamp(*args, **kwargs):
    return _case_integrity().stamp(*args, **kwargs)


def anchor_daily(folder, external=None):
    folder = Path(folder)
    external = external or protected_folder(folder)
    if not external:
        return {"anchored": False, "reason": "IT-controlled anchor folder is not configured or available"}
    external = Path(external)
    from case_store import file_lock, atomic_write, create_only_write, case_json

    with file_lock(folder, "integrity-anchor"):
        context = _case_integrity().VerificationContext(folder, external)
        if any(p["recovery"] for p in context.pending.values()):
            raise ValueError("Administrator must complete pending recovery before anchoring")
        heads = {}
        for path in sorted(plain_json_files(folder)):
            record = case_json(read_plain_bytes(path))
            if record.get("format") != "madison-case-file":
                continue
            status = require_valid(record, folder, context)
            if record.get("schema", 1) < 5:
                continue
            heads[record["case"]["number"]] = {
                "headHash": status["headHash"],
                "commitHash": status["commitHash"],
                "seq": len(record["integrity"]["entries"]),
            }
        known = carry_forward(heads, context)
        migrated = registry(folder)["entries"]
        registry_hash = hash_bytes(canonical(migrated))
        # Immutable snapshots keep every prior receipt valid if publication fails.
        # A content-addressed digest also makes retries after a lost acknowledgment exact.
        day = datetime.now(timezone.utc).date().isoformat()
        destination = folder / "_integrity"
        destination.mkdir(exist_ok=True)
        digest = {
            "format": "madison-integrity-digest",
            "day": day,
            "complete": True,
            "known": known,
            "entries": [{"heads": heads, "registryHash": registry_hash, "registryLength": len(migrated)}],
        }
        raw = canonical(digest)
        identity = hash_bytes(raw)
        target = destination / (day + "-" + identity + ".json")
        if target.exists():
            if target.read_bytes() != raw:
                raise ValueError("Retained digest changed")
        else:
            atomic_write(target, raw)
        expected = canonical({"digestFile": target.name, "sha256": identity})
        if any(json.loads(p.read_text(encoding="utf-8")).get("digestFile") == target.name for p in external.glob("*.sha256")):
            return {"anchored": True, "day": day, "entries": 1, "digestFile": target.name}
        # Timestamp sorts new receipt generations before older ones; UUID prevents collision.
        receipt = external / (datetime.now(timezone.utc).strftime("%Y-%m-%d-%H%M%S%f") + "-" + identity + ".sha256")
        # The anchor folder may let this account add files but not rename or delete them, so no temporary file is used.
        create_only_write(receipt, expected)
        return {"anchored": True, "day": day, "entries": 1, "digestFile": target.name}


def anchored_today(folder):
    """True when this City day already has a successful anchor; automatic anchoring then waits for the next day."""
    from case_store import city_day

    try:
        status = json.loads((Path(folder) / "_integrity" / "anchor-status.json").read_text(encoding="utf-8"))
        return status.get("anchored") is True and city_day(status["at"]) == city_day()
    except OSError, ValueError, TypeError, KeyError, AttributeError:
        return False


# Hidden temporary files an interrupted atomic write leaves behind. Readers ignore them; a write finishes in seconds,
# so one a day old belongs to no write in progress.
STALE_TEMPORARY_SECONDS = 24 * 3600
_SWEPT = {}


def sweep_stale_temporaries(folder, now=None):
    """Remove day-old `._dw-*.tmp` files from the case folder and its `_integrity` folder, at most once per City
    day per folder for this helper. The IT anchor folder is never touched: it takes no temporary files and may
    refuse deletion. Returns the number removed; a file that cannot be removed is left for the next day."""
    from case_store import city_day

    folder = Path(folder)
    day = city_day()
    if _SWEPT.get(str(folder)) == day:
        return 0
    _SWEPT[str(folder)] = day
    cutoff = (time.time() if now is None else now) - STALE_TEMPORARY_SECONDS
    removed = 0
    for place in (folder, folder / "_integrity"):
        try:
            candidates = list(place.glob("._dw-*.tmp"))
        except OSError:
            continue
        for path in candidates:
            try:
                if path.is_file() and not path.is_symlink() and path.stat().st_mtime < cutoff:
                    path.unlink()
                    removed += 1
            except OSError:
                pass
    return removed


def anchor_after_save(folder, force=False):
    """Daily anchoring after saves and on the helper's clock: at most one successful anchor per City day, so the
    cost of verifying the share is paid once a day rather than on every save. Administrator recovery forces it."""
    try:
        sweep_stale_temporaries(folder)
    except OSError, ValueError:
        pass  # housekeeping never blocks anchoring
    if not force and anchored_today(folder):
        return {"anchored": True, "skipped": True, "reason": "Already anchored today"}
    try:
        result = anchor_daily(folder)
    except ValueError:
        result = {"anchored": False, "reason": "Integrity anchoring needs administrator review; protected evidence was preserved"}
    except OSError, RuntimeError, AttributeError, TypeError, KeyError, IndexError, RecursionError:
        result = {"anchored": False, "reason": "Protected anchoring is pending; contact IT if it continues"}
    try:
        from case_store import atomic_write

        path = Path(folder) / "_integrity" / "anchor-status.json"
        path.parent.mkdir(exist_ok=True)
        status = {"format": "madison-anchor-status", "at": stamp(), **result}
        if "entries" in status:
            status["digestEntryCount"] = status.pop("entries")
        atomic_write(path, canonical(status))
    except OSError:
        pass  # a diagnostic write cannot undo an acknowledged case save
    return result


def anchor_health(folder):
    if folder:
        try:
            registry(folder)
        except ValueError, OSError:
            return "Migration registry is damaged; contact an administrator"
    if not _case_integrity().SETTINGS.exists():
        return "WARNING: no external anchor configured; the migration registry is on the same share. IT must choose a protected destination"
    if folder and protected_folder(folder):
        try:
            status = json.loads((Path(folder) / "_integrity/anchor-status.json").read_text(encoding="utf-8"))
            if not status.get("anchored"):
                return status.get("reason", "Anchoring needs administrator review")
        except OSError, ValueError:
            pass
        return "Configured and reachable"
    return "Configured destination unavailable or invalid; not externally anchored"
