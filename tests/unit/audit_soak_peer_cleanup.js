/* Regression derived from the independent reviewer's controlled reproduction.
   Owned helper cleanup, including leader exit and TERM-resistant descendants; no chromium is launched. */
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict");
const root = path.resolve(__dirname, "../..");
const file = path.join(root, "tools/soak_peers.cjs");
const { helperPeer } = require(file);
const output = fs.mkdtempSync(path.join(os.tmpdir(), "dw-soak-cleanup-")),
  expectClosed = true;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function info(pid) {
  try {
    const stat = fs.readFileSync("/proc/" + pid + "/stat", "utf8"),
      parts = stat
        .slice(stat.lastIndexOf(")") + 2)
        .trim()
        .split(/\s+/);
    return {
      state: parts[0],
      group: Number(parts[2]),
      session: Number(parts[3]),
      start: parts[19],
      cmdline: fs.readFileSync("/proc/" + pid + "/cmdline", "utf8"),
    };
  } catch (e) {
    if (["ENOENT", "ESRCH"].includes(e.code)) return null;
    throw e;
  }
}
async function fixture(ignoreTerm) {
  const folder = fs.mkdtempSync(path.join(output, "cleanup-fixture-")),
    logs = path.join(folder, "out"),
    marker = "independent-owned-" + crypto.randomBytes(12).toString("hex");
  fs.mkdirSync(path.join(folder, "tools"));
  fs.mkdirSync(logs);
  const metadata = path.join(logs, "owned-descendant.json");
  const ready = path.join(logs, "owned-descendant.ready");
  const childCode =
    (ignoreTerm ? "import signal; signal.signal(signal.SIGTERM,signal.SIG_IGN); " : "") +
    'import time,sys; from pathlib import Path; Path(sys.argv[2]).write_text("ready"); time.sleep(600)';
  fs.writeFileSync(
    path.join(folder, "tools/soak_helper.py"),
    `import json,os,subprocess,sys\nfrom pathlib import Path\nfor line in sys.stdin:\n command=json.loads(line)\n if command.get('close'):\n  print(json.dumps({'closed':True}),flush=True)\n  break\n child=subprocess.Popen([sys.executable,'-c',${JSON.stringify(childCode)},${JSON.stringify(marker)},${JSON.stringify(ready)}],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)\n Path(sys.argv[2]).joinpath('owned-descendant.json').write_text(json.dumps({'pid':child.pid,'leader':os.getpid(),'marker':${JSON.stringify(marker)}}))\n raise SystemExit(3)\n`,
  );
  let peer, owned, start;
  try {
    peer = helperPeer(folder, logs, "unused-no-browser");
    let failure = null;
    try {
      await peer.checkpoint(5);
    } catch (e) {
      failure = e.message;
    }
    assert.ok(failure, "actual checkpoint must refuse leader exit");
    for (let n = 0; n < 100 && !fs.existsSync(metadata); n++) await sleep(20);
    owned = JSON.parse(fs.readFileSync(metadata, "utf8"));
    assert.equal(owned.marker, marker);
    for (let n = 0; n < 250 && !fs.existsSync(ready); n++) await sleep(20);
    assert.ok(fs.existsSync(ready), "descendant must install signal policy before cleanup");
    start = info(owned.pid);
    assert.ok(start && start.cmdline.includes(marker), "descendant must be our unique fixture");
    const begun = Date.now();
    await peer.close(false);
    const after = info(owned.pid),
      alive = !!after && after.state !== "Z";
    assert.equal(alive, !expectClosed, "actual cleanup behavior");
    return {
      ignoreTerm,
      checkpointRefusal: failure,
      leader: owned.leader,
      descendant: owned.pid,
      group: start.group,
      session: start.session,
      aliveAfterActualClose: alive,
      cleanupElapsedMs: Date.now() - begun,
      expectedClosed: expectClosed,
      descendantSignalPolicyReady: true,
    };
  } finally {
    if (!owned && fs.existsSync(metadata)) owned = JSON.parse(fs.readFileSync(metadata, "utf8"));
    if (owned) {
      const current = info(owned.pid);
      if (current && current.state !== "Z") {
        assert.ok(current.cmdline.includes(marker), "refuse to signal an unrelated PID");
        if (start) assert.equal(current.start, start.start, "refuse reused PID");
        process.kill(owned.pid, "SIGKILL");
        for (let n = 0; n < 100; n++) {
          const latest = info(owned.pid);
          if (!latest || latest.state === "Z") break;
          await sleep(20);
        }
        const last = info(owned.pid);
        assert.ok(!last || last.state === "Z", "owned descendant cleanup must finish");
      }
    }
    if (peer)
      try {
        await peer.close(false);
      } catch {}
    fs.rmSync(folder, { recursive: true, force: true });
  }
}
(async () => {
  if (process.platform !== "linux") {
    console.log("SKIP Linux-only diagnostic process-group fixture");
    fs.rmSync(output, { recursive: true, force: true });
    return;
  }
  const rows = [];
  for (const ignore of [false, true]) rows.push(await fixture(ignore));
  console.log("PASS diagnostic cleanup: failed checkpoints refused; ordinary and TERM-resistant owned descendants stopped", JSON.stringify(rows));
  fs.rmSync(output, { recursive: true, force: true });
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
