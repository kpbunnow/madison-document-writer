"""Per-user browser bootstrap; session tokens never appear on public pages."""

import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import stat
import subprocess
import tempfile
from collections.abc import Callable

from runtime_paths import no_window

NAME = ".helper-session.json"


def profile_folder() -> Path:
    return Path(os.environ["LOCALAPPDATA"]) / "MadisonDocWriter" if os.environ.get("LOCALAPPDATA") else Path.home() / ".local/state/MadisonDocWriter"


def windows_privacy(path: Path, create: bool = False) -> None:
    """Known Windows PowerShell validates or sets an explicit current-user DACL."""
    exe = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    command = (
        "$ErrorActionPreference='Stop';$p=$env:DW_SESSION_FILE;$sid=[System.S"
        "ecurity.Principal.WindowsIdentity]::GetCurrent().User;\nif($env:DW_S"
        "ESSION_CREATE -eq '1'){$acl=New-Object System.Security.AccessControl"
        ".FileSecurity;$acl.SetAccessRuleProtection($true,$false);foreach($id"
        " in @($sid.Value,'S-1-5-18')){$rule=New-Object System.Security.Acces"
        "sControl.FileSystemAccessRule((New-Object System.Security.Principal."
        "SecurityIdentifier($id)),'FullControl','Allow');$acl.AddAccessRule($"
        "rule)};Set-Acl -LiteralPath $p -AclObject $acl}else{$acl=Get-Acl -Li"
        "teralPath $p;if(!$acl.AreAccessRulesProtected){throw 'Session ACL is"
        " inherited'};foreach($rule in $acl.Access){$id=$rule.IdentityReferen"
        "ce.Translate([System.Security.Principal.SecurityIdentifier]).Value;i"
        "f($rule.AccessControlType -eq 'Allow' -and $id -notin @($sid.Value,'"
        "S-1-5-18')){throw 'Session ACL permits another account'}}}"
    )
    subprocess.run(
        [str(exe), "-NoProfile", "-NonInteractive", "-Command", command],
        env={
            **os.environ,
            # A PowerShell 7 parent can supply incompatible Security cmdlets to Windows PowerShell 5.1.
            # Load only the modules belonging to the known system executable; retain the same private DACL checks.
            "PSModulePath": str(exe.parent / "Modules"),
            "DW_SESSION_FILE": str(path),
            "DW_SESSION_CREATE": "1" if create else "0",
        },
        capture_output=True,
        check=True,
        timeout=15,
        creationflags=no_window(),
    )


def check_private(path: Path) -> None:
    if path.is_symlink() or not path.is_file():
        raise ValueError("The helper session file is unsafe. Start from the trusted installed shortcut.")
    if os.name == "nt":
        windows_privacy(path)
    else:
        info = path.stat()
        # The POSIX-only function is resolved only in the existing non-Windows branch.
        current_user_id: Callable[[], int] = getattr(os, "getuid")
        if info.st_uid != current_user_id() or stat.S_IMODE(info.st_mode) & 0o077:
            raise ValueError("The helper session file must be readable only by this user.")


def prepare(token: str, folder: str | Path | None = None) -> str:
    folder = Path(folder) if folder else profile_folder()
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / NAME
    if path.exists():
        check_private(path)
        value = json.loads(path.read_text(encoding="utf-8"))
        previous = value["bootstrap"]
        if not isinstance(previous, str) or len(previous) != 43:
            raise ValueError("The helper browser session file is invalid; preserve drafts and contact the administrator.")
    # A new bootstrap secret for every launch. While the helper is stopped, another local process can claim the
    # loopback port and serve a page at the same origin, which can read the secret the browser stored. A secret from an
    # earlier launch therefore opens nothing. The launcher's new window stores the current one, so open tabs reconnect
    # by reloading after the shortcut starts the helper. The earlier value is only validated, so a damaged file is
    # still refused rather than silently replaced. This does not stop code an attacker leaves running at the origin.
    master = secrets.token_urlsafe(32)
    fd, temp = tempfile.mkstemp(prefix=".session-", dir=folder)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            os.chmod(temp, 0o600)
            if os.name == "nt":
                windows_privacy(Path(temp), create=True)
            json.dump({"token": token, "bootstrap": master}, stream)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temp, path)
    finally:
        Path(temp).unlink(missing_ok=True)
    return master


def launch_token() -> str:
    path = profile_folder() / NAME
    check_private(path)
    value = json.loads(path.read_text(encoding="utf-8"))
    token = value.get("token")
    if not isinstance(token, str) or len(token) != 43:
        raise ValueError("No current helper session is available. Restart from the trusted installed shortcut.")
    return token


# A launcher's readiness challenge: random URL-safe text. The helper answers with an HMAC keyed by its private
# session token, so the launcher can tell this user's helper from another program on the port before it hands over
# the session (the token reaches only the process that wrote this user's private session file).
CHALLENGE = re.compile(r"[A-Za-z0-9_-]{22,128}")


def status_proof(token: str, challenge: str) -> str:
    return hmac.new(token.encode("utf-8"), b"dw-status:" + challenge.encode("ascii"), hashlib.sha256).hexdigest()


# Browser storage is scoped to the loopback origin including the port. Avoid
# cookies: cookies are shared across ports and could leak to another local app.
BOOTSTRAP_SCRIPT = Path(__file__).with_name("session-bootstrap.js").read_text(encoding="utf-8")
