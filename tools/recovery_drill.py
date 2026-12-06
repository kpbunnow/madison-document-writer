"""Isolated end-to-end recovery drill on synthetic records (item 8 of the December 5, 2026 backlog).

Every folder is created fresh under a private temporary directory: a disposable shared folder, a disposable
IT-protected anchor folder and a disposable helper installation. Nothing reads or writes a configured share, the
helper's installed folders or the integrity settings next to the helper; a drill run that finds one of its paths
outside its own temporary directory stops. The records are the synthetic issued case the Windows recovery suites use.

The drill issues the synthetic case, adds a retained note, files two PDF originals through the real operation
receipts, anchors the folder, and keeps a whole-folder copy at two moments (the "earlier" and the "current" backup)
together with a private helper recovery copy and a downloaded case record. It then restores each supported form into a
new empty location and checks what the manual says an operator must check: case and event identities, frozen
versions, PDF and print-source hashes, exact retries of held saves and PDF filings, and the instruction the program
gives when a restore cannot be trusted. Each restore is timed. With --browser, the device-side forms (workspace backup
download and restore, crash recovery, held saves) also run against the production page and the real helper in
Chromium through tests/windows/browser_recovery.cjs --portable, and their results are included.

The record is written to build/recovery-drill/recovery-drill.json (or --out). It is development evidence on
synthetic data in this environment; it is not native Windows, SMB, City or legal acceptance.
"""

import argparse
import base64
import copy
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tempfile
import time
import uuid

ROOT = Path(__file__).resolve().parents[1]
for part in ("helper", "tools", "policy", "tests/unit", "tests/fixtures", "build/generated", "tests/windows"):
    if str(ROOT / part) not in sys.path:
        sys.path.insert(0, str(ROOT / part))

import artifact_store  # noqa: E402
import case_integrity  # noqa: E402
import case_store  # noqa: E402
import draft_backups  # noqa: E402
import integrity_anchors  # noqa: E402
import server  # noqa: E402
from interruption_recovery import NAME, append_request, fixture  # noqa: E402
from release_evidence import fingerprint, source_provenance  # noqa: E402

FORMAT = "madison-recovery-drill"
CASE_DIR = "Case JSON Files"
DEVICE_SAVE_DELAY_MS = 1500  # draft_save_controls.scheduleDraftSave
RECOVERY_COPY_DELAY_MS = 700  # automatic_recovery.scheduleRecoveryBackup
LIMITS = [
    "Synthetic records in disposable folders on this machine; not native Windows, SMB, City or legal acceptance.",
    "The PDF renderer is a deterministic synthetic renderer; the real Chromium PDF path is covered by the PDF suites.",
    "Whole-folder backups are file copies made by this drill; the City's own backup product and schedule are not exercised.",
    "Program update rollback is exercised by tests/windows/interruption_recovery.py (forced install phases), not repeated here.",
    "Timings are for this machine and synthetic volume; they are not a service-level commitment.",
]


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def tree_hashes(folder):
    """Every file under a folder by relative path, so a restore can be compared byte for byte."""
    folder = Path(folder)
    return {p.relative_to(folder).as_posix(): sha(p.read_bytes()) for p in sorted(folder.rglob("*")) if p.is_file() and not p.name.endswith(".lock")}


class Drill:
    def __init__(self, work, cases):
        self.work = Path(work).resolve()
        self.cases = cases
        self.share = self.work / "share"
        self.anchor = self.work / "it-anchor"
        self.helper = self.work / "device" / "helper"
        self.backups = self.work / "backups"
        self.checks, self.timings, self.findings = [], {}, []
        self.render_count = 0

    # ------------------------------------------------------------------ isolation
    def inside(self, path):
        path = Path(path).resolve()
        if path != self.work and self.work not in path.parents:
            raise RuntimeError("Recovery drill path is outside its disposable folder: " + str(path))
        return path

    def isolate(self):
        for folder in (self.share / CASE_DIR, self.anchor, self.helper, self.backups):
            self.inside(folder).mkdir(parents=True)
        (self.helper / "share.txt").write_text(str(self.share), encoding="utf-8")
        settings = self.helper / "integrity-settings.json"
        settings.write_text(json.dumps({"anchorFolder": str(self.anchor)}), encoding="utf-8")
        self.saved = {
            (server, "HERE"): server.HERE,
            (server, "BACKUP_ROOT"): server.BACKUP_ROOT,
            (server, "make_pdf"): server.make_pdf,
            (case_integrity, "SETTINGS"): case_integrity.SETTINGS,
        }
        server.HERE, server.BACKUP_ROOT, case_integrity.SETTINGS = self.helper, self.helper / "Draft Backups", settings
        server.make_pdf = self.render
        self.os_case_dir = os.environ.pop("DW_CASE_DIR", None)
        for path in (server.share_root(), server.BACKUP_ROOT, case_integrity.protected_folder(self.share / CASE_DIR)):
            self.inside(path)

    def restore_globals(self):
        for (module, name), value in self.saved.items():
            setattr(module, name, value)
        if self.os_case_dir is not None:
            os.environ["DW_CASE_DIR"] = self.os_case_dir

    def render(self, html, target):
        """Deterministic synthetic renderer: the same print source always gives the same bytes."""
        self.render_count += 1
        Path(target).write_bytes(b"%PDF-1.7\n% synthetic drill original\n" + html.encode("utf-8") + b"\n%%EOF\n")
        return str(target)

    def check(self, scenario, passed, **detail):
        self.checks.append({"scenario": scenario, "passed": bool(passed), **detail})
        if not passed:
            raise AssertionError(scenario + ": " + json.dumps(detail, ensure_ascii=False, default=str))

    def timed(self, name, action):
        start = time.perf_counter()
        result = action()
        self.timings[name] = round((time.perf_counter() - start) * 1000, 1)
        return result

    # ------------------------------------------------------------------ producing the records
    def issue(self):
        folder = self.share / CASE_DIR
        request = append_request(folder)
        saved = case_store.save_case(folder, NAME, request["incoming"], request["revision"], request["baseCase"], "windows_recovery_note")
        self.record = saved["file"]
        self.held = request  # the exact save a disconnected browser would hold and retry
        for n in range(1, self.cases):
            value = fixture()
            value["case"]["number"] = f"QA-VOL-{n:04d}"
            value["case"]["id"] = f"case_vol_{n:04d}"
            for event in value["events"]:
                event["payload"]["snapshot"]["frozen"]["case"].update(number=value["case"]["number"], id=value["case"]["id"])
                event["payload"]["snapshot"]["caseId"] = value["case"]["id"]
            case_store.save_case(folder, f"{n} VOLUME LANE - {value['case']['number']}.json", value)

    def operation(self, event):
        snapshot = event["payload"]["snapshot"]
        version = sha(case_integrity.canonical(snapshot))
        operation = {"caseId": self.record["case"]["id"], "caseNumber": self.record["case"]["number"], "docId": snapshot["id"], "version": version}
        tag = "".join(c for c in snapshot["id"] if c.isalnum())[-8:]
        name = f"{self.record['case']['address']} - {snapshot['type']} - {tag}.pdf"
        html = "<!doctype html><title>" + snapshot["type"] + "</title><p>" + self.record["case"]["owner"] + "</p><p>" + version + "</p>"
        return {"operation": operation}, name, html

    def file_pdf(self, event):
        data, name, html = self.operation(event)
        result = artifact_store.file_operation(server, data, name, html)
        return {
            "name": name,
            "sha256": result["sha256"],
            "sourceHash": sha(html.encode()),
            "operationId": result["operationId"],
            "version": data["operation"]["version"],
        }

    def snapshot_copy(self, label):
        target = self.inside(self.backups / label)
        self.timed("backup-" + label, lambda: shutil.copytree(self.share, target))
        return target

    def produce(self):
        self.issue()
        events = self.record["events"]
        issued = [e for e in events if e["type"].endswith(".issued")]
        self.pdfs = [self.file_pdf(issued[0])]
        integrity_anchors.anchor_daily(self.share / CASE_DIR, self.anchor)
        self.earlier = self.snapshot_copy("earlier")
        self.earlier_record = copy.deepcopy(self.record)
        self.earlier_anchor = self.inside(self.backups / "earlier-it-anchor")
        shutil.copytree(self.anchor, self.earlier_anchor)
        # Work after the earlier backup: a second original and a further retained note.
        self.pdfs.append(self.file_pdf(issued[1]))
        later = copy.deepcopy(self.record)
        later["events"].append(
            {
                "id": "drill_after_backup",
                "type": "document.annotated",
                "at": "2026-09-02T12:00:00Z",
                "by": "inspector_1",
                "payload": {"docId": "notice_1", "text": "Synthetic note added after the earlier backup."},
            }
        )
        folder = self.share / CASE_DIR
        current = json.loads((folder / NAME).read_bytes())
        saved = case_store.save_case(folder, NAME, later, case_store.digest(case_store.encoded(current)), current["case"], "drill_after_backup")
        self.record = saved["file"]
        integrity_anchors.anchor_daily(folder, self.anchor)
        self.current = self.snapshot_copy("current")
        self.case_download = (folder / NAME).read_bytes()  # "Download case record" saves these exact bytes.
        # A private helper recovery copy of an unfinished draft, written by the real helper owner.
        self.workspace_id, self.case_key = "a" * 32, "b" * 32
        self.recovery_payload = {
            "format": "madison-draft-recovery",
            "version": 1,
            "workspace": self.workspace_id,
            "case": self.case_key,
            "docs": [{"id": "draft_1", "caseId": "case_a", "items": [{"id": "i1", "text": "Unfinished wording: José — kept."}]}],
        }
        self.recovery_copy = draft_backups.backup_write({"workspace": self.workspace_id, "case": self.case_key, "backup": self.recovery_payload})

    # ------------------------------------------------------------------ restoring and checking
    def restored(self, label, source, include_receipts=True):
        target = self.inside(self.work / "restored" / label)

        def copy_back():
            shutil.copytree(source, target)
            if not include_receipts:
                shutil.rmtree(target / server.OUTDIR_NAME / "_operations")

        self.timed("restore-copy-" + label, copy_back)
        return target

    def point_at(self, share):
        (self.helper / "share.txt").write_text(str(share), encoding="utf-8")

    def verify_folder(self, share):
        """Each case's verdict as the helper reaches it: one shared context, or (as the reporting index and case
        reads do when the retained evidence itself cannot be read) each record verified on its own."""
        folder = share / CASE_DIR
        try:
            context, self.context_error = case_integrity.VerificationContext(folder, self.anchor), ""
        except (OSError, ValueError, TypeError, KeyError) as error:
            context, self.context_error = None, "Retained integrity evidence could not be verified: " + str(error).replace(str(self.work), "<drill>")
        verdicts = {}
        for path in sorted(folder.glob("*.json")):
            record = json.loads(path.read_bytes())
            verdicts[record["case"]["number"]] = case_integrity.verify_record(record, folder, self.anchor, context)
        return verdicts

    def identities(self, record):
        return {
            "caseId": record["case"]["id"],
            "caseNumber": record["case"]["number"],
            "events": [e["id"] for e in record["events"]],
            "frozenVersions": {
                e["payload"]["snapshot"]["id"]: sha(case_integrity.canonical(e["payload"]["snapshot"]))
                for e in record["events"]
                if "snapshot" in e["payload"]
            },
        }

    def drill_current_share(self):
        share = self.restored("current", self.current)
        self.check("whole-folder-restore-is-byte-identical", tree_hashes(share) == tree_hashes(self.current), files=len(tree_hashes(share)))
        verdicts = self.timed("verify-current", lambda: self.verify_folder(share))
        self.check(
            "every-restored-case-verifies-against-the-IT-anchor",
            all(v["valid"] and v.get("anchored") for v in verdicts.values()) and len(verdicts) == self.cases,
            cases=len(verdicts),
        )
        restored = json.loads((share / CASE_DIR / NAME).read_bytes())
        self.check(
            "case-event-and-frozen-version-identities-unchanged",
            self.identities(restored) == self.identities(self.record),
            **self.identities(restored),
        )
        self.point_at(share)
        renders = self.render_count
        outbox = share / server.OUTDIR_NAME
        for pdf in self.pdfs:
            receipt = json.loads((outbox / "_operations" / (pdf["operationId"] + ".json")).read_bytes())
            raw = (outbox / pdf["name"]).read_bytes()
            self.check(
                "PDF-original-and-receipt-match:" + pdf["name"],
                sha(raw) == pdf["sha256"] == receipt["sha256"] == sha(base64.b64decode(receipt["pdf"]))
                and receipt["binding"]["sourceHash"] == pdf["sourceHash"]
                and receipt["binding"]["operation"]["version"] == pdf["version"],
                sha256=pdf["sha256"],
                sourceHash=pdf["sourceHash"],
            )
        replay = [self.file_pdf(e) for e in [e for e in self.record["events"] if e["type"].endswith(".issued")]]
        self.check(
            "PDF-filing-retry-replays-the-receipt-without-rendering",
            [r["sha256"] for r in replay] == [p["sha256"] for p in self.pdfs] and self.render_count == renders,
        )
        retry = self.timed(
            "held-save-retry-current",
            lambda: case_store.save_case(
                share / CASE_DIR, NAME, self.held["incoming"], self.held["revision"], self.held["baseCase"], "windows_recovery_note"
            ),
        )
        after = json.loads((share / CASE_DIR / NAME).read_bytes())
        self.check(
            "held-save-exact-retry-is-already-committed-without-duplicate",
            retry.get("alreadyCommitted") is True and [e["id"] for e in after["events"]] == self.identities(self.record)["events"],
        )

    def drill_earlier_share(self):
        """Restoring the earlier backup over the current anchor: the program must not accept the older folder as current."""
        share = self.restored("earlier", self.earlier)
        self.point_at(share)
        verdicts = self.verify_folder(share)
        verdict = verdicts[self.record["case"]["number"]]
        shown = {k: str(verdict.get(k)).replace(str(self.work), "<drill>") for k in ("valid", "label", "eventId", "expected", "actual")}
        self.findings.append({"earlierBackupVerdict": shown, "earlierBackupIndex": self.context_error})
        self.check(
            "earlier-backup-is-refused-as-changed-outside-the-program",
            verdict["valid"] is False and verdict["label"] == "This record was changed outside the program",
            label=verdict["label"],
        )
        lost = [e["id"] for e in self.record["events"] if e["id"] not in {x["id"] for x in self.earlier_record["events"]}]
        missing_pdfs = [p["name"] for p in self.pdfs if not (share / server.OUTDIR_NAME / p["name"]).exists()]
        self.window = {"eventsAfterEarlierBackup": lost, "pdfOriginalsAfterEarlierBackup": missing_pdfs}
        self.check(
            "recoverable-window-is-the-work-after-the-backup",
            lost == ["drill_after_backup"] and missing_pdfs == [self.pdfs[1]["name"]],
            **self.window,
        )
        renders = self.render_count
        later = [e for e in self.record["events"] if e["type"].endswith(".issued")][1]
        try:
            self.file_pdf(later)
            refusal = ""
        except ValueError as error:
            refusal = str(error)
        self.check(
            "missing-shared-receipt-with-a-device-receipt-needs-administrator-review",
            refusal == "Shared PDF operation receipt is missing; administrator review required" and self.render_count == renders,
            instruction=refusal,
        )

    def drill_earlier_share_and_anchor(self):
        """Rolling the IT anchor folder back with the share removes the only evidence of the later work: the older
        folder then verifies as current. The anchor folder's protection is what makes a stale restore visible."""
        anchor, self.anchor = self.anchor, self.inside(self.work / "restored" / "earlier-it-anchor")
        try:
            shutil.copytree(self.earlier_anchor, self.anchor)
            share = self.restored("earlier-with-anchor", self.earlier)
            verdicts = self.verify_folder(share)
        finally:
            self.anchor = anchor
        self.check(
            "earlier-backup-with-a-rolled-back-anchor-folder-verifies-as-current",
            all(v["valid"] for v in verdicts.values()) and not self.context_error,
            finding="stale restore undetectable once the IT anchor folder is also rolled back",
        )

    def drill_damaged_share(self):
        share = self.restored("damaged", self.current)
        path = share / CASE_DIR / NAME
        record = json.loads(path.read_bytes())
        record["case"]["owner"] = "Changed outside the program"
        path.write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")
        verdict = self.verify_folder(share)[record["case"]["number"]]
        self.check(
            "a-changed-restored-case-is-named-not-accepted",
            verdict["valid"] is False and verdict["label"] == "This record was changed outside the program",
            eventId=verdict["eventId"],
        )
        pdf = share / server.OUTDIR_NAME / self.pdfs[0]["name"]
        pdf.write_bytes(pdf.read_bytes() + b"tamper")
        self.point_at(share)
        try:
            self.file_pdf([e for e in self.record["events"] if e["type"].endswith(".issued")][0])
            refusal = ""
        except ValueError as error:
            refusal = str(error)
        self.check(
            "a-changed-PDF-original-is-never-overwritten", refusal == "Archived PDF changed; original was not overwritten", instruction=refusal
        )

    def drill_case_record_download(self):
        record = json.loads(self.case_download)
        verdict = self.timed("verify-case-download", lambda: case_integrity.verify_record(record))
        self.check(
            "downloaded-case-record-verifies-on-its-own",
            verdict["valid"] is True and self.identities(record) == self.identities(self.record),
            headHash=verdict.get("headHash"),
        )

    def drill_recovery_copy(self):
        listed = [(b["workspace"], b["case"], b["name"]) for b in draft_backups.backup_list()["backups"]]
        read = self.timed(
            "read-recovery-copy",
            lambda: draft_backups.backup_read({"workspace": self.workspace_id, "case": self.case_key, "name": self.recovery_copy["name"]}),
        )
        self.check(
            "helper-recovery-copy-reads-back-exactly",
            read["backup"] == self.recovery_payload and listed == [(self.workspace_id, self.case_key, self.recovery_copy["name"])],
            name=self.recovery_copy["name"],
        )
        stored = server.BACKUP_ROOT / self.workspace_id / self.case_key / self.recovery_copy["name"]
        stored.write_bytes(stored.read_bytes().replace("kept".encode(), "lost".encode()))
        try:
            draft_backups.backup_read({"workspace": self.workspace_id, "case": self.case_key, "name": self.recovery_copy["name"]})
            refusal = ""
        except ValueError as error:
            refusal = str(error)
        self.check("a-changed-recovery-copy-is-refused", refusal == "Draft backup checksum does not match", instruction=refusal)

    def run(self):
        started = time.perf_counter()
        self.isolate()
        try:
            self.timed("produce", self.produce)
            self.drill_current_share()
            self.drill_earlier_share()
            self.drill_earlier_share_and_anchor()
            self.drill_damaged_share()
            self.drill_case_record_download()
            self.drill_recovery_copy()
        finally:
            self.restore_globals()
        self.timings["total"] = round((time.perf_counter() - started) * 1000, 1)


BROWSER_SCENARIOS = (
    "committed-draft-notes-import-walk-and-held-save-survive-browser-termination",
    "uncommitted-IndexedDB-write-rolls-back-after-browser-termination",
    "browser-and-helper-restart-retains-work-until-explicit-clear-confirmation",
    "actual-IndexedDB-abort-preserves-prior-bytes-and-retry-commits",
    "failed-required-read-blocks-editing-and-restart-restores-original-work",
    "held-save-reconnects-to-real-helper-without-duplicate-issuance",
    "downloaded-workspace-backup-restores-and-survives-subsequent-crash",
)


def browser_result_matches(report, run_id, source, runtime):
    if not isinstance(report, dict):
        return False
    checks = report.get("checks")
    if not isinstance(checks, list) or any(
        not isinstance(check, dict) or check.get("passed") is not True or not isinstance(check.get("scenario"), str) for check in checks
    ):
        return False
    return (
        report.get("passed") is True
        and report.get("format") == "madison-browser-recovery"
        and report.get("version") == 1
        and isinstance(report.get("browserVersion"), str)
        and bool(report.get("browserVersion"))
        and report.get("mode") == "portable-not-Windows-evidence"
        and sorted(check.get("scenario", "") for check in checks) == sorted(BROWSER_SCENARIOS)
        and report.get("drillRun") == run_id
        and report.get("sourceCommit") == source["sourceCommit"]
        and report.get("sourceInputsSha256") == source["verifiedInputsSha256"]
        and report.get("sourceClean") == source["sourceClean"]
        and report.get("runtimeHashes") == runtime
    )


def browser_drill(out):
    """Accept only fresh, complete device-form results from this exact source/runtime and invocation."""
    target = Path(out).parent / "browser"
    target.mkdir(parents=True, exist_ok=True)
    (target / "browser.json").unlink(missing_ok=True)
    run_id = uuid.uuid4().hex
    source = source_provenance(ROOT, fingerprint(ROOT))
    runtime = {name: sha((ROOT / "build/dist" / name).read_bytes()) for name in ("madison-document-writer.html", "madison-reports.html")}
    start = time.perf_counter()
    result = subprocess.run(
        ["node", str(ROOT / "tests/windows/browser_recovery.cjs"), "--portable"],
        cwd=ROOT,
        env={**os.environ, "DW_WINDOWS_OUTPUT": str(target), "PYTHON": sys.executable, "DW_RECOVERY_DRILL_RUN": run_id},
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    elapsed = round((time.perf_counter() - start) * 1000, 1)
    try:
        report = json.loads((target / "browser.json").read_text(encoding="utf-8"))
    except OSError, ValueError:
        report = {}
    valid = browser_result_matches(report, run_id, source, runtime)
    if not isinstance(report, dict):
        report = {}
    return {
        "passed": result.returncode == 0 and valid,
        "mode": report.get("mode"),
        "checks": report.get("checks", []),
        "workspaceRestoreMs": report.get("workspaceRestoreMs"),
        "elapsedMs": elapsed,
        "browserVersion": report.get("browserVersion"),
        "source": source,
        "runtimeHashes": runtime,
        "drillRun": run_id,
        "error": result.stderr[-2000:] if result.returncode else "" if valid else "Missing, incomplete or mismatched browser evidence",
    }


def write_drill_report(out, report):
    out.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=".drill-", suffix=".json", dir=out.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            json.dump(report, stream, indent=2, ensure_ascii=False)
            stream.write("\n")
        os.replace(temporary, out)
    finally:
        Path(temporary).unlink(missing_ok=True)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--out", default=str(ROOT / "build/recovery-drill/recovery-drill.json"))
    parser.add_argument("--cases", type=int, default=25, help="synthetic cases in the disposable shared folder")
    parser.add_argument("--browser", action="store_true", help="also run the device-side forms in Chromium")
    args = parser.parse_args(argv)
    if args.cases < 1:
        parser.error("--cases must be at least 1")
    out = Path(args.out).resolve()
    if out.is_relative_to(ROOT) and not out.is_relative_to(ROOT / "build"):
        parser.error("--out must be under build/ or in an isolated folder outside the source checkout")
    inputs = fingerprint(ROOT)
    source = source_provenance(ROOT, inputs)
    report = {
        "runId": uuid.uuid4().hex,
        "status": "running",
        "source": source,
        "format": FORMAT,
        "version": 1,
        "mode": "portable-synthetic-not-acceptance",
        "platform": platform.platform(),
        "python": platform.python_version(),
        "cases": args.cases,
        "passed": False,
        "limits": LIMITS,
    }
    write_drill_report(out, report)
    with tempfile.TemporaryDirectory(prefix="dw-recovery-drill-") as work:
        drill = Drill(work, args.cases)
        try:
            drill.run()
            report["passed"] = True
        except Exception as error:  # the record names the failure; the exit code carries it
            report["error"] = f"{type(error).__name__}: {error}"
        report.update(
            checks=drill.checks,
            timingsMs=drill.timings,
            findings=drill.findings,
            recoverableWindow={
                "wholeFolderBackup": "Everything written to the shared folder after the restored backup was taken is outside it.",
                "measured": getattr(drill, "window", None),
                "deviceSaveDelayMs": DEVICE_SAVE_DELAY_MS,
                "recoveryCopyDelayMs": RECOVERY_COPY_DELAY_MS,
                "device": "Unfinished work reaches this device's database about 1.5 s after the last edit and the helper "
                "recovery copy about 0.7 s after that save; both are on the same computer, so losing the computer loses "
                "both, and only a downloaded workspace backup or issued records on the share survive it.",
            },
        )
    if args.browser:
        report["browser"] = browser_drill(out)
        report["passed"] = report["passed"] and report["browser"]["passed"]
    if fingerprint(ROOT) != inputs or source_provenance(ROOT, inputs) != source:
        report["passed"] = False
        report["error"] = "Source/runtime changed during the recovery drill; repeat from unchanged inputs"
    report["status"] = "completed" if report["passed"] else "failed"
    write_drill_report(out, report)
    print(("PASS" if report["passed"] else "FAIL") + f" recovery drill: {len(report.get('checks', []))} checks, record {out}")
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
