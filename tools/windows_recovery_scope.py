"""Decide whether a pull request needs the Windows interruption and recovery exercise.

The workflow always reports one "Windows recovery" result, so it can be a required check. This decides whether the
slow Windows job runs or is deliberately skipped. Any event other than a pull request, and a file list GitHub may have
truncated, runs the exercise. A file list that cannot be read fails the check rather than skipping it.
"""

import sys
from pathlib import Path

# Keep equal to the push paths in .github/workflows/windows-recovery.yml (audit_development_workflow checks this).
PATHS = (
    ".github/workflows/windows-recovery.yml",
    "tests/windows/**",
    "tests/unit/audit_r28_helper.py",
    "tests/unit/audit_workflow.py",
    "app/**",
    "helper/**",
    "policy/**",
    "tools/**",
    "package.json",
    "package-lock.json",
    "requirements-bootstrap.txt",
    "requirements-dev.txt",
    "version.json",
)
# GitHub lists at most 3,000 files for a pull request; a list that long may be incomplete.
LISTING_LIMIT = 3000


def relevant(name: str) -> bool:
    return any(name.startswith(path[:-2]) if path.endswith("/**") else name == path for path in PATHS)


def decide(event: str, names: list[str]) -> bool:
    if event != "pull_request" or len(names) >= LISTING_LIMIT:
        return True
    return any(relevant(name) for name in names)


def main(argv: list[str]) -> int:
    event, listing = argv[1], Path(argv[2])
    names = [line for line in listing.read_text(encoding="utf-8").splitlines() if line] if event == "pull_request" else []
    print("run=" + ("true" if decide(event, names) else "false"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
