/* Serial production-browser diagnostic. Synthetic private data only; never merge/release evidence.
   node tools/soak_workspace.cjs --minutes 120 --sizes 5,50,500 --output /workspace/soak-results */
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  crypto = require("node:crypto"),
  { execFileSync } = require("node:child_process"),
  { parseArgs } = require("node:util");
const ROOT = path.resolve(__dirname, ".."),
  sha = (data) => crypto.createHash("sha256").update(data).digest("hex");

function verifySource(root, source) {
  const git = (args) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
  assert.equal(git(["rev-parse", "HEAD"]).trim(), source.commit, "diagnostic source commit changed");
  assert.equal(git(["status", "--porcelain"]).trim(), "", "diagnostic source is no longer clean");
  assert.deepEqual(git(["ls-files", "-z"]).split("\0").filter(Boolean), Object.keys(source.inputs), "diagnostic tracked paths changed");
  for (const [name, digest] of Object.entries(source.inputs))
    assert.equal(sha(fs.readFileSync(path.join(root, name))), digest, "diagnostic input changed: " + name);
}

async function finishReport(report, started, write, cleanup) {
  try {
    await cleanup();
  } catch (error) {
    report.passed = false;
    report.status = "failed";
    report.cleanupError = String(error.stack || error);
    throw error;
  } finally {
    report.elapsedMs = Date.now() - started;
    report.completed = new Date().toISOString();
    write();
  }
}

function options(args) {
  const { values } = parseArgs({
    args,
    options: {
      minutes: { type: "string", default: "120" },
      sizes: { type: "string", default: "5,50,500" },
      "pace-ms": { type: "string", default: "2000" },
      output: { type: "string" },
    },
  });
  const minutes = Number(values.minutes),
    sizes = values.sizes.split(",").map(Number),
    paceMs = Number(values["pace-ms"]);
  assert.ok(Number.isFinite(minutes) && minutes >= 0 && minutes <= 240, "minutes: 0–240 (0 is a short harness check)");
  assert.ok(
    sizes.length && new Set(sizes).size === sizes.length && sizes.every((n) => Number.isInteger(n) && n >= 2 && n <= 10000),
    "unique workspace sizes: 2–10000",
  );
  assert.ok(Number.isFinite(paceMs) && paceMs >= 0 && paceMs <= 60000, "pace-ms: 0–60000");
  assert.ok(values.output, "an isolated output directory is required");
  return { minutes, sizes, paceMs, output: path.resolve(values.output) };
}

async function run(config) {
  const { chromium } = require("playwright"),
    { assertProductionPage } = require("../tests/fixtures/built_bundle.cjs"),
    workflow = require("../tests/browser/browser_long_session.js");
  // Refuse to overwrite a prior run, including an interrupted one. A fresh folder is required.
  fs.mkdirSync(config.output);
  const clean = !execFileSync("git", ["status", "--porcelain"], { cwd: ROOT, encoding: "utf8" }).trim();
  assert.ok(clean, "commit the diagnostic implementation before collecting evidence");
  const names = execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" }).split("\0").filter(Boolean),
    inputs = Object.fromEntries(names.map((name) => [name, sha(fs.readFileSync(path.join(ROOT, name)))]));
  const buildEnv = { ...process.env };
  delete buildEnv.DW_TEST_BUILD;
  delete buildEnv.DW_COVERAGE_BUILD;
  execFileSync(process.env.PYTHON || "python3", ["tools/build.py"], { cwd: ROOT, env: buildEnv, stdio: "inherit" });
  const started = Date.now(),
    report = { mode: "diagnostic", passed: false, status: "running", started: new Date(started).toISOString(), config, phases: [] },
    sources = Object.fromEntries(
      [
        "tools/soak_workspace.cjs",
        "tools/soak_reports.cjs",
        "tools/soak_peers.cjs",
        "tools/soak_helper.py",
        "tests/browser/browser_r50_import.js",
        "tests/browser/browser_long_session.js",
        "tests/fixtures/built_bundle.cjs",
        "package-lock.json",
      ].map((name) => [name, sha(fs.readFileSync(path.join(ROOT, name)))]),
    ),
    html = Buffer.from(assertProductionPage(path.join(ROOT, "build/dist/madison-document-writer.html"))),
    reportsHTML = Buffer.from(assertProductionPage(path.join(ROOT, "build/dist/madison-reports.html")));
  report.source = {
    commit: execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim(),
    clean: !execFileSync("git", ["status", "--porcelain"], { cwd: ROOT, encoding: "utf8" }).trim(),
    productionSha256: sha(html),
    reportsSha256: sha(reportsHTML),
    inputs,
    harness: sources,
  };
  assert.ok(report.source.clean, "commit the diagnostic implementation before collecting evidence");
  const write = () => {
    fs.writeFileSync(path.join(config.output, "progress.tmp"), JSON.stringify(report, null, 2) + "\n");
    fs.renameSync(path.join(config.output, "progress.tmp"), path.join(config.output, "results.json"));
  };
  write();
  const server = http.createServer((request, response) => {
    const writer = request.url === "/" || request.url === "/madison-document-writer.html",
      reports = request.url === "/madison-reports.html",
      page = writer || reports;
    response.writeHead(page ? 200 : 503, { "Content-Type": page ? "text/html; charset=utf-8" : "application/json" });
    response.end(
      writer
        ? html
        : reports
          ? reportsHTML.toString().replace("<head>", '<head><meta name="docwriter-token" content="synthetic-soak-only">')
          : '{"error":"Synthetic disconnected helper"}',
    );
  });
  let browser, helper;
  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
    helper = require("./soak_peers.cjs").helperPeer(ROOT, config.output, chromium.executablePath());
    report.helperSamples = helper.samples;
    report.runtime = { node: process.version, chromium: browser.version(), platform: process.platform, arch: process.arch };
    const host = { url: () => "http://127.0.0.1:" + server.address().port + "/" };
    for (const caseCount of config.sizes) {
      const folder = path.join(config.output, "cases-" + caseCount);
      fs.mkdirSync(folder);
      const phase = { caseCount, passed: false, samples: [] };
      report.phases.push(phase);
      const axe = async (page) => {
        if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ content: fs.readFileSync(require.resolve("axe-core"), "utf8") });
        const result = await page.evaluate(async () =>
          window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] } }),
        );
        assert.equal(result.violations.length, 0, JSON.stringify(result.violations.map((v) => ({ id: v.id, nodes: v.nodes.length }))));
      };
      const reportPeer = await require("./soak_reports.cjs")(browser, host.url(), folder, caseCount);
      const imports = await require("./soak_peers.cjs").importPeer(browser, host.url(), folder, axe);
      phase.importSamples = imports.samples;
      let result;
      try {
        result = await workflow(browser, host, folder, axe, {
          caseCount,
          durationMs: (config.minutes * 60000) / config.sizes.length,
          paceMs: config.paceMs,
          async checkpoint(cycles) {
            await reportPeer.checkpoint(cycles);
            await imports.checkpoint(cycles);
            await helper.checkpoint(caseCount);
          },
          onSample(sample) {
            phase.samples.push(sample);
            phase.reportsSamples = reportPeer.samples;
            write();
            process.stdout.write(
              JSON.stringify({
                caseCount,
                cycles: sample.cycles,
                heapBytes: sample.heapBytes,
                listeners: sample.jsEventListeners,
                elapsedSeconds: Math.round((Date.now() - started) / 1000),
              }) + "\n",
            );
          },
        });
      } finally {
        try {
          phase.reports = await reportPeer.close(!!result);
        } finally {
          phase.imports = await imports.close(!!result);
        }
      }
      Object.assign(phase, result);
      write();
    }
    report.helper = await helper.close();
    helper = null;
    assert.ok(Date.now() - started >= config.minutes * 60000);
    report.passed = true;
    report.status = "completed";
  } catch (error) {
    report.status = "failed";
    report.error = String(error.stack || error);
    throw error;
  } finally {
    await finishReport(report, started, write, async () => {
      try {
        if (helper) await helper.close(false);
      } finally {
        try {
          if (browser) await browser.close();
        } finally {
          await new Promise((resolve) => server.close(resolve));
        }
      }
      verifySource(ROOT, report.source);
    });
  }
  return report;
}
module.exports = { options, verifySource, finishReport };
if (require.main === module)
  run(options(process.argv.slice(2))).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
