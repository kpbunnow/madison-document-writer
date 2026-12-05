"""Integrity publication: the publication intent, reconciling an interrupted publication, publishing a record, and reconstructing the registry.

Names that tests substitute on case_integrity are read through case_integrity when each operation runs (the delegates
below and the `_case_integrity().name` reads); case_integrity re-exports every name defined here.
"""

from pathlib import Path
from plain_files import plain_json_files, read_plain_bytes
import json


def _case_integrity():
    import case_integrity

    return case_integrity


def canonical(*args, **kwargs):
    return _case_integrity().canonical(*args, **kwargs)


def hash_bytes(*args, **kwargs):
    return _case_integrity().hash_bytes(*args, **kwargs)


def register_migration(*args, **kwargs):
    return _case_integrity().register_migration(*args, **kwargs)


def registry(*args, **kwargs):
    return _case_integrity().registry(*args, **kwargs)


def verify_record(*args, **kwargs):
    return _case_integrity().verify_record(*args, **kwargs)


def intent_path(folder, number):
    """One pending transaction per case, named from the normalized case number that read_intent checks against. A raw
    number with doubled spaces or filename characters would otherwise leave an intent that can never be read back."""
    from case_store import case_number_key

    return Path(folder) / "_integrity" / "transactions" / (hash_bytes(case_number_key(number).casefold().encode()) + ".json")


def _baseline_hash(raw):
    """Empty, or 64 lowercase hexadecimal characters."""
    return isinstance(raw, str) and not (raw and (len(raw) != 64 or any(c not in "0123456789abcdef" for c in raw)))


def read_intent(path):
    try:
        value = json.loads(Path(path).read_text(encoding="utf-8"))
    except ValueError:
        raise ValueError("Pending integrity transaction is damaged; contact an administrator") from None
    from case_store import safe_json_name, case_file_key, case_number_key

    if not isinstance(value, dict) or value.get("format") != "madison-integrity-transaction" or not isinstance(value.get("recovery"), bool):
        raise ValueError("Pending integrity transaction is damaged; contact an administrator")
    safe_json_name(value["fileName"])
    number = case_number_key(value["record"]["case"]["number"])
    if Path(path).name != intent_path(Path(path).parent.parent.parent, number).name or case_file_key(value["fileName"]) != number:
        raise ValueError("Pending integrity transaction identity changed")
    if not all(_baseline_hash(value.get(key)) for key in ("previousRevision", "previousRecordHash")):
        raise ValueError("Pending integrity transaction baseline is invalid")
    if hash_bytes(canonical(value["record"])) != value["recordHash"] or not verify_record(value["record"])["valid"]:
        raise ValueError("Pending integrity transaction is damaged; contact an administrator")
    return value


def _automatic_restart_intent(intent):
    """Only a missing-file restart can resume without administrator recovery approval."""
    note = intent["record"]["integrity"]["genesis"].get("administrativeRecovery", {})
    return (
        intent["recovery"]
        and not intent["previousRevision"]
        and not intent["previousRecordHash"]
        and note.get("automatic") is True
        and note.get("missingCaseFile") is True
        and note.get("administrator") == "automatic"
    )


def reconcile_publication(folder, number, allow_recovery=False):
    """Caller owns the case lock. Complete only the exact durable planned write."""
    from case_store import atomic_write, encoded

    path = intent_path(folder, number)
    if not path.exists():
        return False
    intent = read_intent(path)
    if intent["recovery"] and not allow_recovery and not _automatic_restart_intent(intent):
        raise ValueError("An administrator must resume the pending record recovery before saving")
    target = Path(folder) / intent["fileName"]
    raw = read_plain_bytes(target) if target.exists() else None
    actual = hash_bytes(raw) if raw is not None else ""
    planned = encoded(intent["record"])
    if actual not in (intent["previousRevision"], hash_bytes(planned)):
        raise ValueError("Case changed during a pending integrity transaction; administrator review required")
    if actual != hash_bytes(planned):
        atomic_write(target, planned)
    register_migration(folder, intent["record"], target.name, recovery=intent["recovery"])
    path.unlink()
    return True


def publish_record(folder, target, record, previous=None, recovery=False):
    """Durable intent -> case -> registry -> completion; retries reuse the genesis."""
    from case_store import atomic_write, encoded

    retained = [e for e in registry(folder)["entries"] if e["caseNumber"].casefold() == record["case"]["number"].casefold()]
    if not recovery and retained:
        if retained[-1]["genesisHash"] != record["integrity"]["genesis"]["hash"]:
            raise ValueError(_case_integrity().GENESIS_CONFLICT)
        atomic_write(target, encoded(record))
        return
    path = intent_path(folder, record["case"]["number"])
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        raise ValueError("Complete the pending integrity transaction before another save")
    value = {
        "format": "madison-integrity-transaction",
        "fileName": Path(target).name,
        "previousRevision": hash_bytes(previous) if previous is not None else "",
        "previousRecordHash": hash_bytes(canonical(json.loads(previous))) if previous is not None else "",
        "record": record,
        "recordHash": hash_bytes(canonical(record)),
        "recovery": recovery,
    }
    atomic_write(path, encoded(value))
    reconcile_publication(folder, record["case"]["number"], allow_recovery=recovery)


def reconstruct_registry(folder):
    """Only intact schema-5 cases can bootstrap the registry; reuse known registrations for this startup only."""
    from case_store import case_json, validate_case

    root = Path(folder)
    if not root.is_dir():
        return
    try:
        retained = {e["caseNumber"].casefold(): e["genesisHash"] for e in registry(root)["entries"]}
    except OSError, ValueError, RecursionError:
        return  # reads expose damaged metadata; never replace it with a new baseline
    for path in sorted(plain_json_files(root)):
        try:
            record = case_json(read_plain_bytes(path))
            if isinstance(record, dict) and record.get("format") == "madison-case-file" and record.get("schema") == 5:
                validate_case(record, legacy=True)
                if not verify_record(record)["valid"]:
                    continue
                number, genesis = record["case"]["number"].casefold(), record["integrity"]["genesis"]["hash"]
                if retained.get(number) == genesis:
                    continue
                # New/conflicting evidence still goes through the original locked, fresh registry check.
                register_migration(root, record, path.name, reconstructed=True)
                retained[number] = genesis
        except OSError, ValueError, KeyError, TypeError, RecursionError:
            continue  # reads expose failures; never repair corrupt files
