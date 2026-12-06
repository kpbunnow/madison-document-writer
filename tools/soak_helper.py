"""Persistent, disposable Linux HTTP helper peer for the serial soak. JSON-line input/output only.

Each checkpoint creates an independent synthetic share and protected-anchor folder, uses the actual store to publish
its retained two-document fixture, retries a committed save through HTTP and renders/files an original with actual
Chromium. A simulated share filing failure puts that original in the local outbox; HTTP retry must transfer the
same receipt/bytes without rendering again. The checkpoint then removes only its own disposable fixture. The HTTP
server and Python owners persist across checkpoints. This does not exercise native SMB, Outlook or City permissions.
"""

import gc
import hashlib
import http.client
import json
import shutil
import sys
import tempfile
import threading
import time
import tracemalloc
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
for part in ("helper", "tools", "policy", "tests/unit", "tests/fixtures", "build/generated", "tests/windows"):
    sys.path.insert(0, str(ROOT / part))

import server
from audit_critical_decisions import Helper
from recovery_drill import CASE_DIR, NAME, Drill


def resources():
    """Actual Linux descriptors/RSS and live Python allocation; never Windows handle evidence."""
    gc.collect()
    status = Path("/proc/self/status").read_text(encoding="utf-8")
    rss = next(line.split()[1] for line in status.splitlines() if line.startswith("VmRSS:"))
    children = []
    for task in Path("/proc/self/task").iterdir():
        try:
            children.extend((task / "children").read_text(encoding="utf-8").split())
        except FileNotFoundError:
            pass
    return {
        "fileDescriptors": len(list(Path("/proc/self/fd").iterdir())),
        "rssBytes": int(rss) * 1024,
        "pythonLiveBytes": tracemalloc.get_traced_memory()[0],
        "threads": threading.active_count(),
        "childProcesses": len(set(children)),
    }


def assert_no_locks(root):
    assert not list(Path(root).rglob("*.lock")), "Checkpoint left a shared lock"


class Peer:
    def __init__(self, chrome, output):
        self.helper = Helper()
        self.helper.setUp()
        self.temp = tempfile.TemporaryDirectory(prefix="helper-work-", dir=output)
        self.work = Path(self.temp.name)
        # Only the diagnostic executable wrapper receives Linux container flags. Production renderer stays unchanged.
        self.wrapper = self.work / "chromium"
        self.wrapper.write_text("#!/bin/sh\nexec " + self.shell_quote(chrome) + ' --no-sandbox --disable-dev-shm-usage "$@"\n', encoding="utf-8")
        self.wrapper.chmod(0o700)
        self.count = 0
        tracemalloc.start()

    @staticmethod
    def shell_quote(value):
        return "'" + value.replace("'", "'\"'\"'") + "'"

    def post(self, route, data):
        connection = http.client.HTTPConnection("127.0.0.1", server.PORT, timeout=120)
        try:
            connection.request(
                "POST",
                route,
                json.dumps(data).encode(),
                {"Content-Type": "application/json", "X-DocWriter-Token": server.SESSION_TOKEN},
            )
            response = connection.getresponse()
            return response.status, json.loads(response.read())
        finally:
            connection.close()

    def save_retry(self, drill):
        target = drill.share / CASE_DIR / NAME
        original = target.read_bytes()
        request = {
            "name": NAME,
            "file": drill.held["incoming"],
            "baseRevision": drill.held["revision"],
            "baseCase": drill.held["baseCase"],
            "idempotencyEvent": "windows_recovery_note",
        }
        for _ in range(2):
            status, answer = self.post("/cases/save", request)
            assert status == 200 and answer["alreadyCommitted"], answer
            assert target.read_bytes() == original, "Exact retry changed issued history or the retained note"

    def pdf_retry(self, drill):
        event = next(e for e in drill.record["events"] if e["type"].endswith(".issued"))
        data, name, html = drill.operation(event)
        html = html.replace("<title>", "<html><head><title>", 1).replace("</title>", "</title></head><body>", 1) + "</body></html>"
        request = {**data, "filename": name, "html": html}
        render, file_bytes = server.make_pdf, server.file_pdf_bytes
        renders = []

        def counted(source, target):
            renders.append(source)
            return render(source, target)

        def disconnected(target, raw):
            if Path(target).is_relative_to(drill.share):
                raise OSError("Synthetic share filing interruption")
            return file_bytes(target, raw)

        with patch.object(server, "make_pdf", counted):
            with patch.object(server, "file_pdf_bytes", disconnected):
                status, queued = self.post("/save-pdf", request)
            assert status == 200 and queued["local"], queued
            original = Path(queued["path"]).read_bytes()
            status, transferred = self.post("/save-pdf", request)
            assert status == 200 and not transferred["local"], transferred
            assert transferred["operationId"] == queued["operationId"]
            assert hashlib.sha256(original).hexdigest() == transferred["sha256"] == queued["sha256"]
            assert Path(transferred["path"]).read_bytes() == original
            assert len(renders) == 1, "A queued original was rendered again on retry"
            status, _ = self.post("/save-pdf", {**request, "html": html + "<p>different source</p>"})
            assert status == 400 and Path(transferred["path"]).read_bytes() == original
        return len(original)

    def step(self, cases):
        assert isinstance(cases, int) and 2 <= cases <= 10000
        self.count += 1
        drill = Drill(self.work / str(self.count), cases)
        started = time.perf_counter()
        drill.isolate()
        try:
            # Restore the actual renderer; the recovery drill's deterministic substitute is not used in this peer.
            server.make_pdf = drill.saved[(server, "make_pdf")]
            with patch.object(server, "find_chrome", return_value=str(self.wrapper)):
                drill.issue()
                self.save_retry(drill)
                pdf_bytes = self.pdf_retry(drill)
            assert_no_locks(drill.work)
        finally:
            drill.restore_globals()
            shutil.rmtree(drill.work)
        sample = resources()
        assert sample["childProcesses"] == 0, "Renderer child remained after completed filing"
        return {
            "passed": True,
            "cases": cases,
            "checkpoint": self.count,
            "operationMs": (time.perf_counter() - started) * 1000,
            "pdfBytes": pdf_bytes,
            **sample,
        }

    def close(self):
        self.helper.tearDown()
        self.helper.doCleanups()
        self.temp.cleanup()
        tracemalloc.stop()


def main():
    if sys.platform != "linux":
        raise RuntimeError("Portable soak descriptor measurements require Linux; this is not native Windows evidence")
    peer = Peer(sys.argv[1], sys.argv[2])
    try:
        for line in sys.stdin:
            command = json.loads(line)
            if command.get("close"):
                print(json.dumps({"closed": True}), flush=True)
                break
            print(json.dumps(peer.step(command["cases"])), flush=True)
    finally:
        peer.close()


if __name__ == "__main__":
    main()
