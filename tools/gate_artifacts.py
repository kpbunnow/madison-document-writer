"""Select a complete same-run producer pair through authenticated GitHub metadata.

The assembler independently checks every sealed file, source/runtime input and pinned toolchain afterwards.
No caller-supplied attempt number alone authorizes reuse.
"""

import hashlib
import io
import json
import re
import shutil
import stat
import zipfile
from datetime import datetime
from http.client import HTTPException
from pathlib import Path, PurePosixPath
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

MAX_ARCHIVE = 512 * 1024 * 1024


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, _req, _fp, _code, _msg, _headers, _newurl):
        return None


class GitHubEvidence:
    def __init__(self, repository, token):
        if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repository) or any(p in {".", ".."} for p in repository.split("/")):
            raise ValueError("Invalid GitHub repository")
        if not token:
            raise ValueError("Authenticated GitHub Actions read access is required")
        self.base, self.token = "https://api.github.com/repos/" + repository, token
        # urllib responses are binary streams, not locale-decoded text files.
        self.open_binary = build_opener(NoRedirect()).open

    def request(self, path):
        if not path.startswith("/actions/") or ".." in path or "#" in path:
            raise ValueError("Invalid GitHub Actions API path")
        return Request(
            self.base + path,
            headers={"Authorization": "Bearer " + self.token, "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"},
        )

    def get(self, path):
        with self.open_binary(self.request(path), timeout=60) as response:
            raw = response.read(32 * 1024 * 1024 + 1)
        if len(raw) > 32 * 1024 * 1024:
            raise ValueError("GitHub metadata response exceeds its bound")
        return json.loads(raw.decode("utf-8"))

    def archive(self, artifact_id):
        try:
            with self.open_binary(self.request("/actions/artifacts/" + str(artifact_id) + "/zip"), timeout=60):
                raise ValueError("Expected the GitHub artifact redirect")
        except HTTPError as error:
            try:
                if error.code != 302:
                    raise ValueError("GitHub artifact redirect unavailable") from None
                location = error.headers.get("Location", "")
            finally:
                error.close()
        target = urlsplit(location)
        if (
            target.scheme != "https"
            or not target.hostname
            or not target.hostname.endswith(".blob.core.windows.net")
            or target.username
            or target.password
            or target.port
            or target.fragment
        ):
            raise ValueError("Unexpected GitHub artifact storage destination")
        # No authorization header is sent to the signed storage URL; redirects are refused.
        try:
            with self.open_binary(Request(location), timeout=60) as response:
                data = response.read(MAX_ARCHIVE + 1)
        except OSError, ValueError, HTTPException:
            raise ValueError("GitHub artifact storage read failed") from None
        if len(data) > MAX_ARCHIVE:
            raise ValueError("GitHub artifact ZIP exceeds its bound")
        return data


def pages(api, path, field):
    rows = []
    for page in range(1, 11):
        result = api.get(path + ("&" if "?" in path else "?") + "per_page=100&page=" + str(page))
        batch = result[field]
        if not isinstance(batch, list) or len(batch) > 100:
            raise ValueError("Malformed GitHub metadata page")
        rows.extend(batch)
        if len(rows) == result["total_count"]:
            return rows
        if len(batch) < 100:
            raise ValueError("Incomplete GitHub metadata pagination")
    raise ValueError("GitHub evidence inventory exceeds pagination bound")


def require_jobs(jobs, run, producer, head):
    for job in jobs:
        if (
            job["run_id"] != int(run)
            or job["run_attempt"] != producer
            or job["head_sha"] != head
            or job["status"] != "completed"
            or job["conclusion"] != "success"
        ):
            raise ValueError("Missing, skipped, failed or mismatched producer job; rerun all jobs")


def timestamp(value):
    try:
        parsed = datetime.fromisoformat(value)
    except TypeError, ValueError:
        raise ValueError("Missing or malformed GitHub execution timestamp; rerun all jobs") from None
    if parsed.tzinfo is None:
        raise ValueError("GitHub execution timestamp must have a timezone")
    return parsed


def require_run(info, repository, run, attempt, head):
    if (
        info["id"] != int(run)
        or info["run_attempt"] != int(attempt)
        or info["head_sha"] != head
        or info["repository"]["full_name"] != repository
        or info["path"] != ".github/workflows/verify.yml"
    ):
        raise ValueError("GitHub run does not match this reviewed source/workflow")
    return timestamp(info.get("run_started_at"))


def execution(jobs):
    # GitHub clones carried jobs with new IDs/attempts/creation times. Their actual execution and steps stay intact.
    return {j["name"]: {k: j[k] for k in ("run_id", "head_sha", "started_at", "completed_at", "steps")} for j in jobs}


def is_carried_pair(jobs, attempt_started):
    carried = []
    for job in jobs:
        begin, end = timestamp(job.get("started_at")), timestamp(job.get("completed_at"))
        if end < begin:
            raise ValueError("Invalid GitHub producer execution interval")
        carried.append(end < attempt_started)
        if begin < attempt_started <= end:
            raise ValueError("Producer execution crosses attempt boundary; rerun all jobs")
    if any(carried) and not all(carried):
        raise ValueError("Mixed fresh and carried producers; rerun all jobs")
    return all(carried)


def _producer_artifact(artifacts, stage, run, producer, head, info):
    name = "stage-" + stage + "-" + str(run) + "-" + str(producer)
    found = [a for a in artifacts if a["name"] == name]
    if len(found) != 1:
        raise ValueError("Missing or ambiguous producer artifact; rerun all jobs")
    artifact = found[0]
    source = artifact["workflow_run"]
    if (
        artifact["expired"] is not False
        or type(artifact["id"]) is not int
        or artifact["id"] <= 0
        or not 0 < artifact["size_in_bytes"] <= MAX_ARCHIVE
        or not re.fullmatch(r"sha256:[0-9a-f]{64}", artifact.get("digest", ""))
        or source["id"] != int(run)
        or source["head_sha"] != head
        or source["repository_id"] != info["repository"]["id"]
        or source["head_repository_id"] != info["head_repository"]["id"]
    ):
        raise ValueError("Expired or mismatched producer artifact metadata")
    return {key: artifact[key] for key in ("id", "name", "digest", "size_in_bytes")}


def _producer_jobs(api, run, producer, head):
    jobs = pages(api, "/actions/runs/" + str(run) + "/attempts/" + str(producer) + "/jobs", "jobs")
    selected = [j for j in jobs if j["name"] in {"regression checks", "browser checks"}]
    if not selected:
        return None  # Some API responses omit carried producer jobs entirely.
    if len(selected) != 2 or {j["name"] for j in selected} != {"regression checks", "browser checks"}:
        raise ValueError("Both complete producers must come from one attempt; rerun all jobs")
    require_jobs(selected, run, producer, head)
    return selected


def select(api, repository, run, attempt, head):
    if not re.fullmatch(r"[1-9][0-9]*", str(run)) or not re.fullmatch(r"[1-9][0-9]*", str(attempt)) or not re.fullmatch(r"[0-9a-f]{40}", head):
        raise ValueError("Identified GitHub run, attempt and source head required")
    info = api.get("/actions/runs/" + str(run))
    require_run(info, repository, run, attempt, head)
    artifacts = pages(api, "/actions/runs/" + str(run) + "/artifacts", "artifacts")
    carried = []
    for producer in range(int(attempt), max(0, int(attempt) - 20), -1):
        prior = info if producer == int(attempt) else api.get("/actions/runs/" + str(run) + "/attempts/" + str(producer))
        started = require_run(prior, repository, run, producer, head)
        selected = _producer_jobs(api, run, producer, head)
        if selected is None:
            continue
        if is_carried_pair(selected, started):
            carried.append((producer, selected))
            continue
        if any(execution(jobs) != execution(selected) for _, jobs in carried):
            raise ValueError("Carried producers differ from their original execution; rerun all jobs")
        pair = {stage: _producer_artifact(artifacts, stage, run, producer, head, info) for stage in ("regression", "browser")}
        return {
            "identity": {"run": str(run), "attempt": str(producer)},
            "assemblyIdentity": {"run": str(run), "attempt": str(attempt)},
            "sourceCommit": head,
            "workflowId": info["workflow_id"],
            "producerJobs": {j["name"]: j["id"] for j in selected},
            "carriedJobs": [{"attempt": str(p), "jobs": {j["name"]: j["id"] for j in jobs}} for p, jobs in carried],
            "artifacts": pair,
        }
    raise ValueError("No complete producer pair found; rerun all jobs")


def _unsafe_entry(entry, names):
    path = PurePosixPath(entry.filename)
    mode = entry.external_attr >> 16
    return (
        path.is_absolute()
        or "\\" in entry.filename
        or ":" in entry.filename
        or any(p in {".", ".."} for p in path.parts)
        or path.as_posix() != entry.filename.rstrip("/")
        or str(path) in names
        or stat.S_ISLNK(mode)
        or stat.S_IFMT(mode) not in {0, stat.S_IFREG, stat.S_IFDIR}
    )


def _check_entries(entries):
    names, total = set(), 0
    if not entries or len(entries) > 10000:
        raise ValueError("Artifact ZIP file count is invalid")
    for entry in entries:
        if _unsafe_entry(entry, names):
            raise ValueError("Unsafe or duplicate artifact ZIP path")
        names.add(str(PurePosixPath(entry.filename)))
        total += entry.file_size
        if total > MAX_ARCHIVE:
            raise ValueError("Artifact expanded payload exceeds its bound")


def _extract(open_entry_binary, entries, destination):
    destination.mkdir(parents=True)
    try:
        for entry in entries:
            target = destination / entry.filename
            if entry.is_dir():
                target.mkdir(parents=True, exist_ok=True)
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                with open_entry_binary(entry) as source, target.open("xb") as output:
                    shutil.copyfileobj(source, output)
    except BaseException:
        shutil.rmtree(destination)
        raise


def unpack(data, artifact, destination):
    if len(data) != artifact["size_in_bytes"] or "sha256:" + hashlib.sha256(data).hexdigest() != artifact["digest"]:
        raise ValueError("Artifact ZIP differs from authenticated GitHub digest/size")
    destination = Path(destination)
    if destination.exists():
        raise ValueError("Artifact destination must be a fresh staging directory")
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        entries = archive.infolist()
        _check_entries(entries)
        _extract(archive.open, entries, destination)  # ZipFile entries are always binary streams.


def assemble_github(root, runner):
    """Resolve/download only authenticated same-run evidence, then use all original assembly checks."""
    import os
    import subprocess
    import tempfile

    from gate_stages import assemble, run_identity

    if os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("GITHUB_JOB") != "full-gate":
        raise ValueError("GitHub evidence reuse is restricted to the Full gate job")
    current, repository = run_identity(), os.environ["GITHUB_REPOSITORY"]
    head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=root, encoding="utf-8").strip()
    api = GitHubEvidence(repository, os.environ.get("GITHUB_TOKEN"))
    selection = select(api, repository, current["run"], current["attempt"], head)
    build = root / "build"
    if build.is_symlink() or build.resolve().parent != root.resolve():
        raise ValueError("Gate staging must remain in this checkout")
    build.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="ci-producers-", dir=build) as temporary:
        folders = []
        for stage in ("regression", "browser"):
            artifact = selection["artifacts"][stage]
            destination = Path(temporary) / stage
            unpack(api.archive(artifact["id"]), artifact, destination)
            folders.append(destination)
        assemble(root, runner, *folders, producer_selection=selection)
