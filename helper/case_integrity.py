"""Helper-owned commit-order hashes and independently retained daily digest anchors."""

import copy
from datetime import datetime, timezone
import hashlib
import json
import re
from integrity_publication import (  # noqa: F401 - callers and tests use these names here
    intent_path,
    read_intent,
    _automatic_restart_intent,
    reconcile_publication,
    publish_record,
    reconstruct_registry,
)
from integrity_anchors import (  # noqa: F401 - callers and tests use these names here
    anchor_daily,
    anchored_today,
    anchor_after_save,
    anchor_health,
)
from pathlib import Path
from plain_files import plain_json_files, read_plain_bytes  # noqa: F401 - tests and retained references use this name on case_integrity
from reporting_reads import ordered_reads
import integrity_verification as verification
import sys
import threading

sys.path.insert(0, str(Path(__file__).with_name("vendor") / "python"))
import rfc8785

SETTINGS = Path(__file__).with_name("integrity-settings.json")
ZERO = "0" * 64


GENESIS_CONFLICT = (
    "This case's migration history conflicts with the evidence the program retained for it, so it was not saved. "
    "Your work is kept on this device. Ask an administrator to review the case before saving again."
)


def canonical(value):
    return rfc8785.dumps(value)


def hash_bytes(raw):
    return hashlib.sha256(raw).hexdigest()


def hashed(previous, value):
    return hash_bytes(previous.encode("ascii") + canonical(value))


def stamp():
    return datetime.now(timezone.utc).isoformat()


def body(record):
    return {k: v for k, v in record.items() if k != "integrity"}


def protected_folder(folder):
    try:
        configured = json.loads(SETTINGS.read_text(encoding="utf-8"))["anchorFolder"]
        path = Path(configured)
        if not path.is_absolute() or path.resolve() == Path(folder).resolve() or Path(folder).resolve() in path.resolve().parents:
            return None
        return path if path.is_dir() else None
    except OSError, ValueError, KeyError, TypeError:
        return None


def _genesis(current, restart):
    old = current.get("events", []) if current else []
    genesis = {
        "sourceSchema": current.get("schema", 1) if current else 5,
        "committedAt": stamp(),
        "eventIds": [e["id"] for e in old],
        "historyHash": hash_bytes(canonical(old)),
        "notice": "History as found; integrity is proven from migration forward.",
    }
    if restart:
        genesis["administrativeRecovery"] = {
            "administrator": "automatic",
            "reason": "The case file was missing from the shared folder, so the program restarted the case history.",
            "quarantineFile": "",
            "priorFileSha256": "",
            "priorAnchoredCommitHash": restart["priorAnchoredCommitHash"],
            "priorGenesisHashes": restart["priorGenesisHashes"],
            "missingCaseFile": True,
            "automatic": True,
        }
    genesis["hash"] = hash_bytes(canonical(genesis))
    return genesis


def _chain_new_events(prior, result):
    """Append an entry for each event not yet chained; return the new head hash."""
    known = set(prior["genesis"]["eventIds"]) | {x["eventId"] for x in prior["entries"]}
    head = prior["entries"][-1]["hash"] if prior["entries"] else prior["genesis"]["hash"]
    for event in result.get("events", []):
        if event["id"] not in known:
            entry = {"eventId": event["id"], "seq": len(prior["entries"]) + 1, "prevHash": head, "hash": hashed(head, event), "committedAt": stamp()}
            prior["entries"].append(entry)
            head = entry["hash"]
            known.add(event["id"])
    return head


def commit_record(current, record, restart=None):
    """The chained record. `restart` (see automatic_restart) starts a new history for a case whose file is gone but whose
    number is retained; its genesis names the prior anchored commit and genesis hashes, so verification can tell it
    from a replaced or forged history."""
    result = copy.deepcopy(record)
    result["schema"] = 5
    prior = copy.deepcopy(current.get("integrity")) if current and current.get("schema") == 5 else None
    if prior is None:
        prior = {"genesis": _genesis(current, restart), "entries": [], "commits": []}
    head = _chain_new_events(prior, result)
    context = {
        "headHash": head,
        "rootHash": hash_bytes(canonical(body(result))),
        "eventOrder": [e["id"] for e in result["events"]],
        "commitTimes": [x["committedAt"] for x in prior["entries"]],
        "committedAt": stamp(),
    }
    previous = prior["commits"][-1]["hash"] if prior["commits"] else ZERO
    if not prior["commits"] or prior["commits"][-1]["context"]["rootHash"] != context["rootHash"]:
        prior["commits"].append({"prevHash": previous, "context": context, "hash": hashed(previous, context)})
    prior["headHash"] = head
    result["integrity"] = prior
    return result


def automatic_restart(folder, number):
    """The note for restarting the history of a case whose file is gone, or None when the number is not retained.

    A case file that was deleted for good leaves the number in the migration registry (and perhaps an external anchor).
    The save then starts a new history instead of being refused forever. Nothing retained is deleted: the old registry
    entries and anchors stay, and the new genesis names the prior anchored commit and the prior genesis hashes so the
    restart is permanent, visible evidence. If any entry for the number is on the share but cannot be used (a link, for
    example), nothing is restarted; a second history beside it would hide the first."""
    from case_store import case_file_key, case_number_key
    from plain_files import LINKED_MESSAGE

    key = case_number_key(number)
    if any(case_file_key(p) == key for p in Path(folder).glob("*.json")):
        raise ValueError(LINKED_MESSAGE)
    context = VerificationContext(folder, protected_folder(folder))
    entries = context.by_number.get(number.casefold(), [])
    if not entries:
        return None
    if intent_path(folder, number).exists():
        raise ValueError("Complete the pending integrity transaction before another save")
    anchored = context.anchors.get(number.casefold())
    return {"priorAnchoredCommitHash": anchored["commitHash"] if anchored else "", "priorGenesisHashes": [e["genesisHash"] for e in entries]}


def registry(folder):
    path = Path(folder) / "_integrity" / "migrated.json"
    if not path.exists():
        return {"format": "madison-migration-registry", "entries": []}
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (ValueError, OSError) as error:
        raise ValueError("Migration registry is damaged; contact an administrator") from error
    if (
        not isinstance(value, dict)
        or value.get("format") != "madison-migration-registry"
        or not isinstance(value.get("entries"), list)
        or any(
            not isinstance(e, dict) or not all(isinstance(e.get(k), str) and e[k] for k in ("caseNumber", "fileName", "genesisHash", "migratedAt"))
            for e in value.get("entries", [])
        )
    ):
        raise ValueError("Migration registry is damaged; contact an administrator")
    return value


def register_migration(folder, record, file_name, reconstructed=False, recovery=False):
    from case_store import file_lock, atomic_write

    with file_lock(Path(folder), "integrity-registry"):
        value = registry(folder)
        number = record["case"]["number"]
        retained = [x for x in value["entries"] if x["caseNumber"].casefold() == number.casefold()]
        if retained and retained[-1]["genesisHash"] == record["integrity"]["genesis"]["hash"]:
            return
        if retained and not recovery:
            raise ValueError(GENESIS_CONFLICT)
        value["entries"].append(
            {
                "caseNumber": number,
                "fileName": file_name,
                "genesisHash": record["integrity"]["genesis"]["hash"],
                "migratedAt": stamp(),
                "reconstructed": reconstructed,
                "administrativeRecovery": recovery,
            }
        )
        path = Path(folder) / "_integrity" / "migrated.json"
        path.parent.mkdir(exist_ok=True)
        atomic_write(path, json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode())


def has_modern_evidence(value):
    if isinstance(value, dict):
        if any(k in value for k in ("integrity", "pricedOn", "policyVersionHash")):
            return True
        if isinstance(value.get("authoringVersion"), (int, float)) and value["authoringVersion"] >= 7:
            return True
        return any(has_modern_evidence(v) for v in value.values())
    return isinstance(value, list) and any(has_modern_evidence(v) for v in value)


# A receipt torn by a crash during its create-only write: every case on the share fails closed until IT removes it.
RECEIPT_DAMAGED = "Protected receipt %s is incomplete or damaged; IT must remove it"
RECEIPT_DAMAGED_PATTERN = re.compile(r"Protected receipt [^\n]+ is incomplete or damaged; IT must remove it")


class VerificationContext:
    """One operation's retained evidence; never cached across requests or saves."""

    def __init__(self, folder, external=None, *, summary_workers=1, summary_reader=None):
        self.folder = Path(folder)
        self.value = registry(folder)
        self.by_number = {}
        for entry in self.value["entries"]:
            self.by_number.setdefault(entry["caseNumber"].casefold(), []).append(entry)
        self.anchors, self._known = {}, {e["caseNumber"].casefold() for e in self.value["entries"]}
        self.complete_day = ""
        self._read_receipts(external or protected_folder(folder))
        for path in (self.folder / "_integrity").glob("*.json"):
            if path.name in ("migrated.json", "anchor-status.json"):
                continue
            # Digests from before the newest complete digest's day are already carried in its known list.
            if self.complete_day and path.name[:10] < self.complete_day:
                continue
            digest = json.loads(path.read_text(encoding="utf-8"))
            for entry in digest.get("entries", []):
                self._known.update(n.casefold() for n in entry.get("heads", {}))
        self.summary_paths = list((self.folder / "Reporting Index").glob("*.json"))
        self._summary_reader, self._summary_workers, self._summaries_read = summary_reader, summary_workers, False
        self._known_lock = threading.Lock()
        self.pending = {}
        for path in (self.folder / "_integrity" / "transactions").glob("*.json"):
            intent = read_intent(path)
            self.pending[intent["record"]["case"]["number"].casefold()] = intent

    @property
    def known(self):
        """Every case number with modern-integrity evidence: registry, protected digests and current summaries.

        Only a record with no retained registry entry needs it (the downgrade check), so the summaries of the whole
        folder are read the first time it is asked for, once per context, instead of on every save and open."""
        # Open-case readers can share this context across worker threads. Never publish a partial inventory or
        # remember an interrupted read as complete: either can make another check miss retained downgrade evidence.
        with self._known_lock:
            if not self._summaries_read:
                known = set(self._known)

                def read_summary(path):
                    try:
                        return json.loads(path.read_text(encoding="utf-8"))
                    except OSError, ValueError:
                        return None

                for summary in ordered_reads(sorted(self.summary_paths), self._summary_reader or read_summary, self._summary_workers):
                    if not isinstance(summary, dict):
                        continue
                    meta = summary.get("integrity")
                    case = summary.get("case")
                    if isinstance(meta, dict) and meta.get("headHash") and isinstance(case, dict) and isinstance(case.get("number"), str):
                        known.add(case["number"].casefold())
                self._known = known
                self._summaries_read = True
            return self._known

    def _read_receipts(self, external):
        """Protected receipts, newest first. The newest complete digest carries every earlier anchor and known number
        forward, so reading stops there; earlier receipts are read only until the first complete one."""
        seen = set()
        for path in sorted(Path(external).glob("*.sha256"), reverse=True) if external else []:
            try:
                receipt = json.loads(path.read_text(encoding="utf-8"))
                name = receipt["digestFile"]
            except (ValueError, KeyError, TypeError) as exc:
                raise ValueError(RECEIPT_DAMAGED % path.name) from exc
            if Path(name).name != name:
                raise ValueError("Invalid digest filename")
            if name in seen:
                continue
            seen.add(name)
            raw = (self.folder / "_integrity" / name).read_bytes()
            if hash_bytes(raw) != receipt["sha256"]:
                raise ValueError("Protected daily digest changed")
            digest = json.loads(raw)
            for entry in reversed(digest["entries"]):
                self._read_digest_entry(entry)
            if digest.get("complete") is True:
                self._known.update(n.casefold() for n in digest.get("known", []))
                self.complete_day = digest["day"]
                return

    def _read_digest_entry(self, entry):
        if "registryHash" in entry:
            prefix = self.value["entries"][: entry["registryLength"]]
            if hash_bytes(canonical(prefix)) != entry["registryHash"]:
                raise ValueError("Anchored migration registry changed")
        for number, head in entry["heads"].items():
            self.anchors.setdefault(number.casefold(), head)
            self._known.add(number.casefold())

    def retained(self, record):
        number = record["case"]["number"].casefold()
        entries = self.by_number.get(number, [])
        pending = self.pending.get(number)
        if pending:
            root = hash_bytes(canonical(record))
            if root == pending["recordHash"]:
                genesis = pending["record"]["integrity"]["genesis"]["hash"]
                if not entries or entries[-1]["genesisHash"] != genesis:
                    entries = entries + [{"genesisHash": genesis, "administrativeRecovery": pending["recovery"]}]
            elif root == pending["previousRecordHash"]:
                # Registry-first interruption is distinguishable from a downgrade.
                genesis = pending["record"]["integrity"]["genesis"]["hash"]
                entries = [e for e in entries if e["genesisHash"] != genesis]
        return entries


def anchor_evidence(record, folder, external=None, context=None):
    if not folder:
        return None, False
    context = context or VerificationContext(folder, external)
    number = record.get("case", {}).get("number", "").casefold()
    pending = context.pending.get(number)
    previous = pending and hash_bytes(canonical(record)) == pending["previousRecordHash"]
    return context.anchors.get(number), bool(context.retained(record)) or (number in context.known and not previous)


def _damaged_verdict(error, failure):
    """The failed verdict for integrity metadata that cannot be read; a structure of the wrong kind is damage, not a crash.
    Damaged shared evidence (the migration registry or a protected receipt) is named as such: it is not a sign that
    this record was changed, and the remedy belongs to an administrator or IT."""
    if str(error) == "Migration registry is damaged; contact an administrator":
        return {**failure("migration registry", "valid registry", str(error)), "label": str(error), "state": "registry-damaged"}
    if RECEIPT_DAMAGED_PATTERN.fullmatch(str(error)):
        return {**failure("protected receipt", "complete receipt", str(error)), "label": str(error), "state": "receipt-damaged"}
    detail = "malformed integrity metadata" if isinstance(error, AttributeError) else str(error) or type(error).__name__
    return failure("integrity metadata", "complete verifiable chain", detail)


def verify_record(record, folder=None, external=None, context=None):
    last = ""

    def failure(event, expected, actual):
        return {
            "valid": False,
            "eventId": event,
            "expected": str(expected),
            "actual": str(actual),
            "lastGoodCommitTime": last,
            "label": "This record was changed outside the program",
            "anchored": False,
        }

    try:
        # Context construction resolves settings once; an existing context already owns this operation's evidence.
        context = context or (VerificationContext(folder, external) if folder else None)
        anchored_case, known = anchor_evidence(record, folder, external, context)
        if record.get("schema", record.get("version", 1)) < 5 or not record.get("integrity"):
            return verification.legacy_verdict(record, known, has_modern_evidence, failure)
        chain = record["integrity"]
        genesis = chain["genesis"]
        retained = context.retained(record) if context else []
        events, verdict = verification.genesis_events(record, genesis, retained, failure, hash_bytes=hash_bytes, canonical=canonical)
        if verdict:
            return verdict
        head = genesis["hash"]
        known = set(genesis["eventIds"])
        last = genesis["committedAt"]
        for seq, entry in enumerate(chain["entries"], 1):
            identity = entry["eventId"]
            actual = hashed(head, events.get(identity))
            if verification.invalid_entry(identity, known, entry, seq, head, actual):
                return failure(identity, entry["hash"], actual)
            known.add(identity)
            head = actual
            last = entry["committedAt"]
        verdict = verification.event_head_verdict(events, known, chain, head, failure)
        if verdict:
            return verdict
        previous, verdict = verification.committed_context(
            record, chain, head, failure, zero=ZERO, hashed=hashed, hash_bytes=hash_bytes, canonical=canonical, body=body
        )
        if verdict:
            return verdict
        anchored = bool(anchored_case)
        if verification.anchor_mismatch(anchored_case, chain, genesis, folder, retained):
            return failure("anchored head", anchored_case["commitHash"], previous)
        return verification.verified_verdict(record, genesis, context, anchored, head, previous, last)
    except (KeyError, TypeError, ValueError, IndexError, OSError, AttributeError) as error:
        return _damaged_verdict(error, failure)


def require_valid(record, folder=None, context=None):
    result = verify_record(record, folder, context=context)
    if not result["valid"]:
        raise ValueError(
            result["label"]
            + " — event "
            + result["eventId"]
            + "; expected "
            + result["expected"]
            + "; actual "
            + result["actual"]
            + "; last good commit "
            + result["lastGoodCommitTime"]
        )
    return result


def carry_forward(heads, context):
    """A complete digest keeps the anchor of every case not present now and every known number, so a verification
    reads only the newest receipt instead of the whole receipt history. Returns the known numbers."""
    present = {number.casefold() for number in heads}
    for number, head in sorted(context.anchors.items()):
        if number not in present:
            heads[number] = head
    return sorted(context.known | present)
