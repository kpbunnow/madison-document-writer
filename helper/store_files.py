"""Shared-folder file transport: safe case names, the cross-PC .locks files, atomic and create-only writes, and first publication.

Names that retained tests substitute on case_store are reached through case_store when each check runs (the
delegates below and the `_store().name(...)` calls); case_store re-exports every function defined here.
"""

from helper_logging import record
from plain_files import UNSAFE_NAME_CHARS
import contextlib
import hashlib
import json
import os
import re
import socket
import tempfile
import threading
import time
import uuid


def _store():
    import case_store

    return case_store


def safe_json_name(name):
    if (
        not isinstance(name, str)
        or not name.lower().endswith(".json")
        or name.startswith(".")
        or any(c in name for c in '\\/:*?"<>|')
        or UNSAFE_NAME_CHARS.search(name)
        or re.search(r"[\t\n\v\f\r]", name)
        or _store().Path(name).name != name
        or len(name) > 220
        or name.endswith((" ", "."))
        or re.match(r"(?i)^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)", name)
    ):
        raise ValueError("Invalid case filename")
    return name


# Locks this helper process holds right now, by kind ("case", "issued-pdf", ...). Memory only: Exit Document
# Writer refuses to stop the helper while any is held. Case numbers and file names are never recorded here.
HELD_LOCKS = {}
HELD_LOCKS_GUARD = threading.Lock()


def held_lock_kinds():
    with HELD_LOCKS_GUARD:
        return sorted(kind for kind, count in HELD_LOCKS.items() if count)


def _hold(kind, change):
    with HELD_LOCKS_GUARD:
        HELD_LOCKS[kind] = HELD_LOCKS.get(kind, 0) + change
        if HELD_LOCKS[kind] <= 0:
            del HELD_LOCKS[kind]


def _lock_blocked(key, gate, administration):
    """The lock protocol's one blocking rule, applied before a lock file is created and again after it is written:
    the recovery gate blocks every other lock, and an administration lock also blocks case locks."""
    return key != "lock-recovery" and gate.exists() or key.startswith("case:") and administration.exists()


def _remove_owned(path, owner, identity=None):
    """Remove the lock file only while it is still this owner's: the same file (by device and inode) when its metadata
    may be incomplete, otherwise by the owner recorded in it. Any failure leaves the file alone."""
    try:
        if identity is not None and (path.stat().st_dev, path.stat().st_ino) == identity:
            path.unlink()
        elif identity is None:
            metadata = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(metadata, dict) and metadata.get("owner") == owner:
                path.unlink()
    except OSError, ValueError:
        pass


def _write_lock_owner(fd, path, owner):
    """Write and flush the new lock's owner metadata; on any failure remove that same file and re-raise."""
    stat = os.fstat(fd)
    identity = (stat.st_dev, stat.st_ino)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            json.dump(
                {"pid": os.getpid(), "host": os.environ.get("COMPUTERNAME") or socket.gethostname(), "at": time.time(), "owner": owner},
                stream,
            )
            stream.flush()
            os.fsync(stream.fileno())
    except BaseException:
        _remove_owned(path, owner, identity)
        raise


@contextlib.contextmanager
def file_lock(folder, key, wait=5):
    locks = _store().Path(folder) / ".locks"
    locks.mkdir(exist_ok=True)
    path = locks / (hashlib.sha256(key.encode()).hexdigest() + ".lock")
    administration = locks / (hashlib.sha256(b"lock-administration").hexdigest() + ".lock")
    deadline = time.monotonic() + wait
    owner = uuid.uuid4().hex
    gate = locks / (hashlib.sha256(b"lock-recovery").hexdigest() + ".lock")

    while True:
        try:
            if _lock_blocked(key, gate, administration):
                raise FileExistsError()
            fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
            _write_lock_owner(fd, path, owner)
            # A gate raised while this lock was being written still wins: give the new lock back.
            if _lock_blocked(key, gate, administration):
                _remove_owned(path, owner)
                raise FileExistsError()
            break
        except FileExistsError:
            if time.monotonic() >= deadline:
                raise RuntimeError(
                    ("Shared saving is busy. Retry shortly; if it continues, ask an administrator to inspect shared locks in Tools & settings.")
                )
            time.sleep(0.05)
    record("lock", "acquired")
    kind = key.split(":", 1)[0]
    _hold(kind, 1)
    try:
        yield
    finally:
        _hold(kind, -1)
        _release(path, owner)


def _release(path, owner, attempts=3):
    """Remove this owner's lock file. A removal the share refuses is retried briefly; one that still fails is logged,
    because the lock then stays until an administrator clears it and later saves report that shared saving is busy."""
    for attempt in range(attempts):
        try:
            metadata = json.loads(path.read_text(encoding="utf-8"))
            if not isinstance(metadata, dict):
                raise ValueError("Lock metadata is not a record")
            if metadata.get("owner") == owner:
                path.unlink(missing_ok=True)
            record("lock", "released")
            return True
        except FileNotFoundError:
            record("lock", "released")
            return True
        except ValueError as error:
            record("lock", "failed", error=error)
            return False  # Ownership cannot be verified; leave the lock for an administrator.
        except OSError as error:
            if attempt + 1 == attempts:
                record("lock", "failed", error=error)
                return False
            time.sleep(0.1)
    return False


def atomic_write(target, body):
    target = _store().Path(target)
    fd, temporary = tempfile.mkstemp(prefix="._dw-", suffix=".tmp", dir=target.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(body)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, target)
    finally:
        _store().Path(temporary).unlink(missing_ok=True)


def create_only_write(target, body):
    """Add one new file to a folder where this account may create files but not rename or delete them (the
    protected anchor folder). It never replaces a file and uses no temporary name, because renaming or removing
    a temporary file is exactly what such a folder refuses. The body is written in one call; a file left
    incomplete by a failure is removed when the folder allows it."""
    target = _store().Path(target)
    fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_BINARY", 0), 0o644)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(body)
            stream.flush()
            os.fsync(stream.fileno())
    except BaseException:
        try:
            target.unlink(missing_ok=True)
        except OSError:
            pass
        raise


def publish_new(target, body):
    """Publish a complete file at a new name, never replacing one that appeared meanwhile.

    Raises FileExistsError when the name exists, including a file written by a
    writer that does not use the program's locks."""
    target = _store().Path(target)
    fd, temporary = tempfile.mkstemp(prefix="._dw-", suffix=".tmp", dir=target.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(body)
            stream.flush()
            os.fsync(stream.fileno())
        if os.name == "nt":
            os.rename(temporary, target)  # Windows rename refuses an existing name
        else:
            os.link(temporary, target)
    finally:
        _store().Path(temporary).unlink(missing_ok=True)
