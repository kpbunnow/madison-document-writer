"""Private draft recovery copies on this helper installation: validating, writing, trimming, listing and reading them. They never enter the shared case folder or the reporting index.

Names that tests substitute on server are read through server when each operation runs (the delegates
below and the `_server().name` reads); server re-exports every name defined here.
"""

from datetime import timezone
from helper_logging import logged
import citation_pricing
import hashlib
import json
import re


def _server():
    import server

    return server


BACKUP_ID = re.compile(r"[a-f0-9]{32}")
BACKUP_KEEP = 24


def backup_location(workspace, case):
    if not isinstance(workspace, str) or not BACKUP_ID.fullmatch(workspace):
        raise ValueError("Invalid workspace identity")
    if not isinstance(case, str) or not BACKUP_ID.fullmatch(case):
        raise ValueError("Invalid backup case identity")
    return _server().BACKUP_ROOT / workspace / case


def _mandatory_draft(c):
    """A scheduled mandatory-appearance charge carries no deposit by rule; the schedule, not the flag, decides."""
    if c.get("mandatoryAppearance") is not True or c.get("amount") not in ("", None):
        return False
    priced = c.get("pricedOn")
    entry = citation_pricing.resolve(
        c.get("ord", ""), "", c.get("scheduleEntryId", "") or "", at=priced if isinstance(priced, str) and len(priced) == 10 else None
    )
    return bool(entry) and (entry.get("rule") or {}).get("kind") == "mandatory"


def validate_draft_deposits(value):
    if isinstance(value, dict):
        for c in value.get("cits", {}).values() if isinstance(value.get("cits"), dict) else []:
            if isinstance(c, dict) and _mandatory_draft(c):
                continue
            if not isinstance(c, dict) or citation_pricing.cents(c.get("amount")) is None or citation_pricing.cents(c.get("amount")) <= 0:
                raise ValueError("Citation needs deposit before saving its draft; retain it as a deposit request")
        for child in value.values():
            validate_draft_deposits(child)
    elif isinstance(value, list):
        for child in value:
            validate_draft_deposits(child)


def _checked_backup(data):
    if set(data) != {"workspace", "case", "backup"}:
        raise ValueError("Invalid draft backup request")
    payload = data["backup"]
    if not isinstance(payload, dict) or payload.get("format") != "madison-draft-recovery" or payload.get("version") != 1:
        raise ValueError("Unsupported draft backup format")
    if payload.get("workspace") != data["workspace"] or payload.get("case") != data["case"]:
        raise ValueError("Draft backup identity differs from its location")
    validate_draft_deposits(payload)
    return payload


def _backups_to_keep(files):
    """Newest eight, then older daily and weekly representatives, up to two pre-replacement snapshots, then newest to the limit."""
    keep = set(files[:8])
    daily = {old.name[:8] for old in files[:8]}
    weekly = {_server().datetime.strptime(old.name[:8], "%Y%m%d").strftime("%Y-%W") for old in files[:8]}
    daily_added, weekly_added, replacement = 0, 0, []
    for old in files[8:]:
        try:
            snapshot = json.loads(old.read_text(encoding="utf-8"))
            day_stamp = _server().datetime.strptime(old.name[:8], "%Y%m%d")
            day, week = old.name[:8], day_stamp.strftime("%Y-%W")
            if snapshot.get("preReplacement"):
                replacement.append(old)
            elif day not in daily and daily_added < 10:
                keep.add(old)
                daily.add(day)
                daily_added += 1
                weekly.add(week)
            elif week not in weekly and weekly_added < 4:
                keep.add(old)
                weekly.add(week)
                weekly_added += 1
                daily.add(day)
        except (OSError, ValueError, TypeError) as error:
            _server().record("backup-retention", "failed", error=error)
            continue
    keep.update(replacement[:2])
    for old in files:
        if len(keep) >= BACKUP_KEEP:
            break
        keep.add(old)
    return keep


def _trim_backups(folder):
    try:
        files = sorted(folder.glob("*.json"), reverse=True)
        keep = _backups_to_keep(files)
        for old in files:
            if old not in keep:
                try:
                    old.unlink()
                except OSError as error:
                    _server().record("backup-retention", "failed", error=error)
    except Exception as error:
        _server().record("backup-retention", "failed", error=error)  # New snapshot stays available.


@logged("backup")
def backup_write(data):
    payload = _checked_backup(data)
    folder = backup_location(data["workspace"], data["case"])
    raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")
    if len(raw) > _server().MAX_BODY:
        raise ValueError("Draft backup exceeds the size limit")
    folder.mkdir(parents=True, exist_ok=True)
    stamp = _server().datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    name = stamp + "-" + hashlib.sha256(raw).hexdigest()[:12] + ".json"
    with _server().file_lock(folder, "draft-backup"):
        _server().atomic_write(folder / name, raw)
        _trim_backups(folder)
    return {"ok": True, "at": stamp, "name": name}


def backup_list():
    rows = []
    if _server().BACKUP_ROOT.is_dir():
        for path in _server().BACKUP_ROOT.glob("*/*/*.json"):
            if not BACKUP_ID.fullmatch(path.parent.name) or not BACKUP_ID.fullmatch(path.parent.parent.name):
                continue
            try:
                payload = json.loads(path.read_text(encoding="utf-8"))
                if payload.get("format") != "madison-draft-recovery":
                    continue
                rows.append(
                    {
                        "workspace": path.parent.parent.name,
                        "case": path.parent.name,
                        "name": path.name,
                        "at": payload.get("at", ""),
                        "number": payload.get("number", ""),
                        "included": payload.get("included", []),
                    }
                )
            except OSError, ValueError, AttributeError:
                rows.append(
                    {"workspace": path.parent.parent.name, "case": path.parent.name, "name": path.name, "at": "", "error": "Unreadable backup"}
                )
    return {"ok": True, "backups": sorted(rows, key=lambda x: x["name"], reverse=True)[:500]}


def backup_read(data):
    if set(data) != {"workspace", "case", "name"}:
        raise ValueError("Invalid draft backup request")
    folder = backup_location(data["workspace"], data["case"])
    name = data["name"]
    if not isinstance(name, str) or not re.fullmatch(r"[0-9]{8}T[0-9]{12}Z-[a-f0-9]{12}\.json", name):
        raise ValueError("Invalid draft backup name")
    raw = (folder / name).read_bytes()
    if hashlib.sha256(raw).hexdigest()[:12] != name[-17:-5]:
        raise ValueError("Draft backup checksum does not match")
    return {"ok": True, "backup": json.loads(raw)}
