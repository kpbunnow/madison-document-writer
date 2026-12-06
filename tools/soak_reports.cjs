/* Long-lived synthetic Reports peer for the serial soak; no City/GIS/share connection. */
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
module.exports = async function reportsPhase(browser, base, folder, caseCount) {
  const context = await browser.newContext({ acceptDownloads: true, timezoneId: "America/Chicago" }),
    page = await context.newPage(),
    errors = [],
    samples = [];
  let fail = false,
    reads = 0,
    exports = 0;
  const summaries = Array.from({ length: caseCount }, (_, n) => ({
    summaryVersion: 6,
    case: {
      number: "QA-SOAK-" + n,
      address: "100 SYNTHETIC ST",
      owner: "SYNTHETIC OWNER",
      ownerAddr: [],
      opened: "2026-01-02",
      noticeIssued: "2026-01-03",
      status: "Notice",
      inspector: "Synthetic",
    },
    violations: [],
    documents: [],
    citations: [],
    referrals: [],
  }));
  await context.addInitScript(() => {
    const urls = new Set(),
      create = URL.createObjectURL.bind(URL),
      revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (...args) => {
      const url = create(...args);
      urls.add(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      urls.delete(url);
      revoke(url);
    };
    window.soakObjectURLs = () => urls.size;
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await context.route("**/reporting/**", (route) => {
    reads++;
    const url = new URL(route.request().url());
    if (fail && url.pathname === "/reporting/index") return route.fulfill({ status: 503, json: { error: "Synthetic interrupted report read" } });
    const json =
      url.pathname === "/reporting/index"
        ? { ok: true, summaries, missing: [], stale: [], unreadable: [], mismatched: [] }
        : url.pathname === "/reporting/parcels"
          ? { ok: true, parcels: {} }
          : { ok: false, notes: ["Synthetic outlines unavailable"] };
    return route.fulfill({ json });
  });
  try {
    await page.goto(new URL("/madison-reports.html", base).href);
    await page.waitForFunction(() => typeof ReportsState !== "undefined" && ReportsState.S.phase !== "loading");
    assert.equal(await page.evaluate(() => ReportsState.S.phase), "ready", await page.evaluate(() => ReportsState.S.error));
    const client = await context.newCDPSession(page);
    await client.send("Performance.enable");
    async function checkpoint(cycles) {
      // Repeated failure/retry through the actual loader must preserve the previous model and recover exactly.
      const started = performance.now();
      const before = await page.evaluate(() => JSON.stringify(ReportsState.S.M.cases.map((c) => c.number)));
      fail = true;
      await page.evaluate(() => loadAll(false));
      assert.equal(await page.evaluate(() => ReportsState.S.phase), "error");
      assert.equal(await page.evaluate(() => JSON.stringify(ReportsState.S.M.cases.map((c) => c.number))), before);
      fail = false;
      await page.evaluate(async () => {
        await loadAll(false);
        ReportsState.S.F.from = "2020-01-01";
        ReportsState.S.F.to = TODAY;
        ReportsState.S.F.asOf = TODAY;
        for (const report of REPORTS) {
          ReportsState.S.screen = report.id;
          ReportsState.S.view = "table";
          render();
        }
        ReportsState.S.screen = "allCases";
        render();
      });
      assert.equal(await page.evaluate(() => ReportsState.S.M.cases.length), caseCount);
      assert.equal(await page.evaluate(() => ReportsState.S.phase), "ready");
      const download = page.waitForEvent("download");
      await page.evaluate(() => exportReportCSV());
      const file = await download;
      await file.saveAs(path.join(folder, "reports-latest.csv"));
      const csv = fs.readFileSync(path.join(folder, "reports-latest.csv"), "utf8");
      assert.ok(
        csv.includes('"All areas","' + caseCount + '","' + caseCount + '","0","0","0","0"'),
        "export must retain the exact synthetic open-case counts",
      );
      exports++;
      await client.send("HeapProfiler.collectGarbage");
      await client.send("HeapProfiler.collectGarbage");
      const dom = await client.send("Memory.getDOMCounters"),
        metrics = await client.send("Performance.getMetrics");
      samples.push({
        cycles,
        operationMs: performance.now() - started,
        objectURLs: await page.evaluate(() => window.soakObjectURLs()),
        ...dom,
        heapBytes: metrics.metrics.find((m) => m.name === "JSHeapUsedSize").value,
        reads,
        exports,
      });
      assert.deepEqual(errors, []);
    }
    return {
      checkpoint,
      samples,
      async close(validate = true) {
        try {
          if (!validate) return { passed: false, reads, exports, samples, errors };
          const first = samples[0],
            last = samples.at(-1);
          assert.ok(first && last, "Reports must actually execute");
          assert.ok(
            samples.every((s) => s.objectURLs <= 3),
            "report object URLs must stay bounded during export",
          );
          await page.waitForFunction(() => window.soakObjectURLs() === 0, null, { timeout: 6000 });
          assert.ok(last.nodes <= first.nodes + 100, "Reports DOM must plateau");
          assert.ok(last.documents <= first.documents + 1, "Reports documents must plateau");
          assert.ok(last.jsEventListeners <= first.jsEventListeners + 12, "Reports listeners must plateau");
          assert.ok(last.heapBytes <= first.heapBytes + 4 * 1024 * 1024, "Reports retained heap must plateau");
          return { passed: true, reads, exports, samples, errors };
        } finally {
          await context.close();
        }
      },
    };
  } catch (error) {
    await context.close();
    throw error;
  }
};
