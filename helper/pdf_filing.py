"""Rendering issued documents to PDF with the installed Chrome, opening Outlook drafts, and filing, finding and checking archived PDF artifacts and the local outbox.

Names that tests substitute on server are read through server when each operation runs (the delegates
below and the `_server().name` reads); server re-exports every name defined here.
"""

from helper_logging import logged
from pathlib import Path
from plain_files import UNSAFE_NAME_CHARS
from runtime_paths import no_window
from urllib.parse import quote
import hashlib
import re, uuid
import render_security
import stat, subprocess, tempfile, shutil


def _server():
    import server

    return server


def share_root(*args, **kwargs):
    return _server().share_root(*args, **kwargs)


def find_chrome():
    names = ["chrome.exe", "msedge.exe"]
    roots = [
        _server().os.environ.get("ProgramFiles", r"C:\Program Files"),
        _server().os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"),
        _server().os.environ.get("LOCALAPPDATA", ""),
    ]
    subs = [
        r"Google\Chrome\Application",
        r"Microsoft\Edge\Application",
    ]
    for r in roots:
        for s in subs:
            for n in names:
                p = Path(r) / s / n
                if p.exists():
                    return str(p)
    if _server().os.name != "nt":
        for n in ("google-chrome", "chromium", "chromium-browser"):
            p = shutil.which(n)
            if p:
                return p
    return None


def find_outlook():
    """Outlook's own /a switch attaches a file to a new message, which is the
    only reliable way to hand a browser-made PDF to the desktop client."""
    roots = [
        _server().os.environ.get("ProgramFiles", r"C:\Program Files"),
        _server().os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"),
    ]
    subs = [
        r"Microsoft Office\root\Office16",
        r"Microsoft Office\Office16",
        r"Microsoft Office\root\Office15",
        r"Microsoft Office\Office15",
    ]
    for r in roots:
        for sub in subs:
            p = Path(r) / sub / "OUTLOOK.EXE"
            if p.exists():
                return str(p)
    return None


@logged("email-draft")
def open_in_outlook(attachment: Path, subject: str, body: str, to: str = "") -> str:
    exe = _server().find_outlook()
    mailto = "mailto:%s?subject=%s&body=%s" % (quote(to or "", safe="@;"), quote(subject or ""), quote(body or ""))
    if exe:
        subprocess.Popen(
            [exe, "/c", "ipm.note", "/m", mailto.removeprefix("mailto:")] + (["/a", str(attachment)] if attachment is not None else []),
            close_fds=True,
            creationflags=no_window(),
        )
        return "outlook"
    # no Outlook found: at least open the default mail client, unattached
    if _server().os.name == "nt":
        _server().os.startfile(mailto)  # noqa: S606
        return "default-client"
    raise RuntimeError("Outlook was not found on this computer")


@logged("pdf")
def make_pdf(html: str, target: Path) -> str:
    html = render_security.contained_html(html)
    chrome = _server().find_chrome()
    if not chrome:
        raise RuntimeError("Chrome or Edge was not found, so the PDF could not be made")
    tmpdir = Path(tempfile.mkdtemp(prefix="dw-"))
    src = tmpdir / "doc.html"
    src.write_text(html, encoding="utf-8")
    # Chrome renders locally, so a disconnected share cannot masquerade as
    # renderer failure. The final atomic write surfaces storage OSError.
    part = tmpdir / (target.name + ".part-" + uuid.uuid4().hex)
    cmd = [
        chrome,
        "--headless=new",
        "--disable-gpu",
        "--disable-background-networking",
        "--disable-component-update",
        "--disable-extensions",
        "--disable-sync",
        "--host-resolver-rules=MAP * ~NOTFOUND",
        "--no-first-run",
        "--no-default-browser-check",
        "--user-data-dir=" + str(tmpdir / "profile"),
        "--no-pdf-header-footer",
        "--print-to-pdf-no-header",
        "--run-all-compositor-stages-before-draw",
        "--virtual-time-budget=6000",
        f"--print-to-pdf={part}",
        src.as_uri(),
    ]
    try:
        with _server().RENDERERS:
            r = subprocess.run(cmd, capture_output=True, timeout=90, creationflags=no_window())
        why = (r.stderr or b"").decode("utf-8", "ignore")[-400:]
        if r.returncode != 0:
            raise RuntimeError(why or "the renderer exited with code %d" % r.returncode)
        if not part.exists() or part.stat().st_size == 0:
            raise RuntimeError(why or "Chrome produced no file")
        with part.open("rb") as fh:
            if fh.read(5) != b"%PDF-":
                raise RuntimeError("the renderer produced something that is not a PDF")
        # A historical issued PDF is immutable. Even a retry with newer
        # formatting cannot replace different bytes at the same name.
        _server().file_pdf_bytes(target, part.read_bytes())
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)
        try:
            if part.exists():
                part.unlink()
        except OSError:
            pass
    return str(target)


PDF_CONFLICT = "An archived PDF already exists with different contents; it was not overwritten"


def archived_pdf_matches(target, raw):
    """False when the name is free; True for identical bytes; refuses links and different bytes."""
    try:
        info = target.lstat()
    except FileNotFoundError:
        return False
    if stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & 0x400 or not stat.S_ISREG(info.st_mode):
        raise ValueError(PDF_CONFLICT)
    if target.read_bytes() != raw:
        raise ValueError(PDF_CONFLICT)
    return True


def file_pdf_bytes(target, raw):
    """The only way a PDF original reaches a filing folder: direct filing, outbox
    transfer and rendering all share this per-name lock and never replace bytes."""
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    with _server().file_lock(target.parent, "issued-pdf:" + target.name):
        if not archived_pdf_matches(target, raw):
            try:
                _server().publish_new(target, raw)
            except FileExistsError:
                # Written meanwhile by something outside the program's locks.
                if not archived_pdf_matches(target, raw):
                    raise ValueError(PDF_CONFLICT) from None
    return str(target)


def safe_name(name: str) -> str:
    name = "".join(c for c in UNSAFE_NAME_CHARS.sub("", name) if c not in '\\/:*?"<>|').strip()
    name = " ".join(name.split())
    if not name:
        name = "Document"
    stem = name[:-4] if name.lower().endswith(".pdf") else name
    stem = stem.rstrip(" .") or "Document"
    if len(stem) > 170:
        tag = re.search(r" - ([A-Za-z0-9]{8})$", stem)
        suffix = (" - " + tag[1]) if tag else ""
        stem = stem[: 145 - len(suffix)] + "-" + hashlib.sha256(stem.encode("utf-8")).hexdigest()[:20] + suffix
    if re.fullmatch(r"(?i)(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?", stem):
        stem = "Document-" + stem
    return stem + ".pdf"


def artifact_candidates(name):
    # A filename is an identity, never a caller-supplied path. Both locations
    # are application-owned; unavailable SMB storage is handled by the outbox.
    if not isinstance(name, str) or name != safe_name(name) or not name.lower().endswith(".pdf"):
        raise ValueError("Invalid archived PDF name")
    return [share_root() / _server().OUTDIR_NAME / name, _server().HERE / _server().OUTDIR_NAME / name]


def verified_artifact(name, checksum, doc_id):
    if not isinstance(checksum, str) or not re.fullmatch(r"[0-9a-f]{64}", checksum):
        raise ValueError("An archived checksum is required; this historical copy cannot be verified")
    if not isinstance(doc_id, str) or not re.fullmatch(r"[A-Za-z0-9_-]{2,100}", doc_id):
        raise ValueError("Invalid document identity")
    tag = re.sub(r"[^A-Za-z0-9]", "", doc_id)[-8:]
    if not tag or not name.endswith(" - " + tag + ".pdf"):
        raise ValueError("Archived PDF does not match this document identity")
    found = []
    for path in dict.fromkeys(artifact_candidates(name)):
        try:
            if not path.is_file():
                continue
            raw = path.read_bytes()
        except OSError:
            continue
        if not raw.startswith(b"%PDF-") or hashlib.sha256(raw).hexdigest() != checksum:
            raise ValueError("An archived PDF conflicts with this document's recorded checksum")
        found.append((path, raw))
    if not found:
        raise FileNotFoundError("The verified issued PDF is missing or shared storage is unavailable")
    return found[0]


def artifact_status(items):
    if not isinstance(items, list) or len(items) > 200:
        raise ValueError("Invalid artifact status list")
    return {"ok": True, "items": [_artifact_item_status(item) for item in items]}


def _artifact_status_identity(item):
    """The item's filename, checksum and document id, under the same name, identity and checksum constraints as read."""
    if not isinstance(item, dict) or set(item) != {"filename", "sha256", "docId"}:
        raise ValueError("Invalid artifact status identity")
    name, sha, docid = item["filename"], item["sha256"], item["docId"]
    if (
        not isinstance(name, str)
        or not isinstance(sha, str)
        or not re.fullmatch(r"[0-9a-f]{64}", sha)
        or not isinstance(docid, str)
        or not re.fullmatch(r"[A-Za-z0-9_-]{2,100}", docid)
    ):
        raise ValueError("Invalid artifact status identity")
    tag = re.sub(r"[^A-Za-z0-9]", "", docid)[-8:]
    if not tag or not name.endswith(" - " + tag + ".pdf"):
        raise ValueError("Artifact does not belong to this document")
    return name, sha, docid


def _artifact_location(label, path, sha):
    try:
        if path.is_file():
            return label if hashlib.sha256(path.read_bytes()).hexdigest() == sha else label + " conflict"
    except OSError:
        return label + " unavailable"
    return None


def _artifact_item_status(item):
    name, sha, docid = _artifact_status_identity(item)
    locations = []
    for label, path in zip(("shared", "local"), artifact_candidates(name)):
        location = _artifact_location(label, path, sha)
        if location is not None:
            locations.append(location)
    return {"docId": docid, "locations": locations}


def outbox_count():
    if share_root() == _server().HERE:
        return 0
    local = _server().HERE / _server().OUTDIR_NAME
    return len(list(local.glob("*.pdf"))) if local.is_dir() else 0
