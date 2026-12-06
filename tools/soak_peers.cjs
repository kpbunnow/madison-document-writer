/* Serial auxiliary peers; all data and processes are owned disposable diagnostics. */
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  { spawn } = require("node:child_process"),
  { createInterface } = require("node:readline");

function processInfo(pid) {
  try {
    const raw = fs.readFileSync("/proc/" + pid + "/stat", "utf8"),
      fields = raw
        .slice(raw.lastIndexOf(")") + 2)
        .trim()
        .split(/\s+/);
    return { state: fields[0], group: Number(fields[2]), session: Number(fields[3]), start: fields[19] };
  } catch (error) {
    if (["ENOENT", "ESRCH"].includes(error.code)) return null;
    throw error;
  }
}

function helperPeer(root, folder, chrome) {
  const log = fs.openSync(path.join(folder, "helper.stderr.log"), "wx"),
    child = spawn(process.env.PYTHON || "python3", [path.join(root, "tools/soak_helper.py"), chrome, folder], {
      cwd: root,
      detached: true,
      stdio: ["pipe", "pipe", log],
    }),
    lines = createInterface({ input: child.stdout })[Symbol.asyncIterator](),
    samples = [];
  fs.closeSync(log);
  const leaderStart = child.pid && processInfo(child.pid)?.start;
  let failed;
  child.on("error", (error) => (failed = error));
  child.stdin.on("error", (error) => (failed = error));
  const exited = new Promise((resolve) => child.once("close", (code) => resolve(code)));
  async function waitExit(ms) {
    let timer;
    try {
      return await Promise.race([
        exited,
        new Promise((_, reject) => (timer = setTimeout(() => reject(Error("Diagnostic helper did not exit")), ms))),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
  function ownedMembers() {
    if (!child.pid) return [];
    assert.ok(leaderStart, "diagnostic process ownership was not captured");
    const leader = processInfo(child.pid);
    assert.ok(!leader || leader.start === leaderStart, "refuse to signal a reused process identity");
    return fs
      .readdirSync("/proc")
      .filter((name) => /^\d+$/.test(name))
      .filter((pid) => {
        const info = processInfo(pid);
        return info && info.group === child.pid && info.session === child.pid && info.state !== "Z";
      });
  }
  function signalOwned(signal) {
    if (ownedMembers().length) {
      try {
        process.kill(-child.pid, signal);
      } catch (error) {
        if (error.code !== "ESRCH") throw error;
      }
    }
  }
  async function stopOwned() {
    signalOwned("SIGTERM");
    for (const signal of ["SIGTERM", "SIGKILL"]) {
      if (signal === "SIGKILL") signalOwned(signal);
      const deadline = Date.now() + 5000;
      while (ownedMembers().length && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 50));
      if (!ownedMembers().length) {
        await waitExit(5000);
        return;
      }
    }
    throw Error("Diagnostic process group did not stop");
  }
  async function request(data) {
    if (failed) throw failed;
    assert.equal(child.exitCode, null, "diagnostic helper exited early");
    child.stdin.write(JSON.stringify(data) + "\n");
    let timer;
    try {
      const response = await Promise.race([
        lines.next(),
        new Promise((_, reject) => (timer = setTimeout(() => reject(Error("Diagnostic helper checkpoint timed out")), 180000))),
      ]);
      assert.equal(response.done, false, "diagnostic helper produced no result; inspect helper.stderr.log");
      return JSON.parse(response.value);
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    samples,
    async checkpoint(cases) {
      const result = await request({ cases });
      assert.equal(result.passed, true);
      assert.equal(result.cases, cases);
      samples.push(result);
    },
    async close(validate = true) {
      try {
        if (!validate) return { passed: false, samples };
        const result = await request({ close: true });
        assert.equal(result.closed, true);
        child.stdin.end();
        assert.equal(await waitExit(10000), 0);
        assert.equal(ownedMembers().length, 0, "diagnostic renderer descendant remained after graceful shutdown");
        const first = samples[0],
          last = samples.at(-1);
        assert.ok(first && last, "the persistent helper must actually run");
        assert.ok(samples.every((s) => s.fileDescriptors <= first.fileDescriptors + 4 && s.threads <= first.threads + 2 && s.childProcesses === 0));
        assert.ok(last.pythonLiveBytes <= first.pythonLiveBytes + 8 * 1024 * 1024, "helper allocations must plateau after GC");
        return { passed: true, samples };
      } finally {
        await stopOwned();
      }
    },
  };
}

async function importPeer(browser, base, folder, axeScreen) {
  const context = await browser.newContext({ timezoneId: "America/Chicago" }),
    page = await context.newPage(),
    samples = [],
    errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(base);
    await page.waitForFunction(() => typeof WriterState !== "undefined" && WriterState.WRITER_READY === true);
    const client = await context.newCDPSession(page);
    await client.send("Performance.enable");
    return {
      samples,
      async checkpoint(cycles) {
        const started = performance.now();
        const result = await require("../tests/browser/browser_r50_import.js")(browser, page, folder, axeScreen);
        assert.equal(result.passed, true);
        await client.send("HeapProfiler.collectGarbage");
        await client.send("HeapProfiler.collectGarbage");
        const dom = await client.send("Memory.getDOMCounters"),
          metrics = await client.send("Performance.getMetrics");
        samples.push({
          cycles,
          operationMs: performance.now() - started,
          ...dom,
          heapBytes: metrics.metrics.find((m) => m.name === "JSHeapUsedSize").value,
        });
        assert.deepEqual(errors, []);
      },
      async close(validate = true) {
        try {
          if (!validate) return { passed: false, samples, errors };
          const first = samples[0],
            last = samples.at(-1);
          assert.ok(first && last, "imports must actually execute");
          assert.ok(last.nodes <= first.nodes + 100 && last.documents <= first.documents + 1 && last.jsEventListeners <= first.jsEventListeners + 12);
          assert.ok(last.heapBytes <= first.heapBytes + 4 * 1024 * 1024, "import resources must plateau");
          return { passed: true, samples, errors };
        } finally {
          await context.close();
        }
      },
    };
  } catch (error) {
    await context.close();
    throw error;
  }
}
module.exports = { helperPeer, importPeer };
