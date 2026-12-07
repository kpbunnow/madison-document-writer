/* Copy diagnostics: only allowlisted, bounded fields; synthetic case content, paths, error text and secrets planted in
   every input never reach the copied text. */
const assert = require("node:assert/strict"),
  path = require("node:path"),
  esbuild = require("esbuild");

(async () => {
  const built = await esbuild.build({
    stdin: { contents: "export * from './support_diagnostics.js';", resolveDir: path.resolve("app/modules") },
    bundle: true,
    write: false,
    format: "cjs",
  });
  const box = { exports: {} };
  new Function("module", "exports", built.outputFiles[0].text)(box, box.exports);
  const { supportDiagnostics, browserFamily } = box.exports;

  const secrets = [
    "QA-DIAG-0042",
    "4242 SYNTHETIC DIAGNOSTIC ROAD",
    "SYNTHETIC PRIVATE OWNER",
    "qa-private-recipient@example.invalid",
    "\\\\synthetic-server\\share\\Case JSON Files",
    "/home/synthetic-user/cases",
    "synthetic-session-token-value",
    "synthetic-bootstrap-secret-value",
    "Synthetic legal narrative text",
    "<p>synthetic document html</p>",
    "Synthetic helper error naming QA-DIAG-0042",
    "X11; Linux x86_64",
  ];
  const helper = {
    ok: true,
    version: "2026.11.30.88",
    outbox: 3,
    caseDir: secrets[4],
    out: secrets[5],
    token: secrets[6],
    bootstrap: secrets[7],
    error: secrets[10],
  };
  const input = {
    build: "2026-11-30 R87",
    helper,
    checks: [
      ["Shared folder reachable", "Available"],
      ["Program/helper versions", "Match"],
    ],
    userAgent: "Mozilla/5.0 (" + secrets[11] + ") AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.8154.6 Safari/537.36",
    pending: [{ cid: secrets[0], name: secrets[1] + " - " + secrets[0] + ".json" }, { cid: "two" }],
    docs: [
      {
        id: "a",
        caseId: secrets[0],
        owner: secrets[2],
        pendingAmendment: { id: "e", payload: { snapshot: { body: secrets[8], html: secrets[9] } } },
      },
      { id: "b", emailedTo: [{ addr: secrets[3] }] },
    ],
    lastWrite: {
      name: secrets[1] + " - " + secrets[0] + ".json",
      ok: false,
      why: secrets[10] + " at " + secrets[4],
      at: "2026-12-07T15:04:05.000Z",
      bytes: 51234,
    },
  };
  const before = JSON.stringify(input);
  const report = supportDiagnostics(input);
  const copied = JSON.stringify(report, null, 2);
  for (const secret of secrets) assert.ok(!copied.includes(secret), "diagnostics must not contain: " + secret);
  assert.equal(JSON.stringify(input), before, "building diagnostics changes nothing");

  // The allowlist, exactly.
  assert.deepEqual(report, {
    program: "2026-11-30 R87",
    helper: "2026.11.30.88",
    browser: "Chrome 159",
    checks: { "Shared folder reachable": "Available", "Program/helper versions": "Match" },
    work: {
      sharedSavesWaiting: 2,
      recordActionsAwaitingConfirmation: 1,
      pdfOutbox: 3,
      lastSharedSave: { result: "not saved or not confirmed", at: "2026-12-07T15:04:05.000Z", textUnits: 51234 },
    },
  });

  // Bounds: counts are capped, text is truncated, and a value that is not the program's own timestamp is dropped.
  const big = supportDiagnostics({
    build: "B".repeat(5000),
    helper: { version: 7, outbox: -1 },
    checks: [["L".repeat(500), "V".repeat(500)]],
    userAgent: undefined,
    pending: new Array(20000).fill({}),
    docs: [],
    lastWrite: { ok: true, at: secrets[4], bytes: 1.5 },
  });
  assert.equal(big.program.length, 200);
  assert.equal(big.helper, "Unavailable");
  assert.equal(big.browser, "Other");
  assert.deepEqual(big.checks, {}, "unknown check labels are excluded, even when their text is bounded");
  assert.equal(big.work.sharedSavesWaiting, 9999);
  assert.equal(big.work.pdfOutbox, null);
  assert.deepEqual(big.work.lastSharedSave, { result: "saved", at: "", textUnits: null });
  assert.ok(JSON.stringify(big).length < 2000, "the copied text stays small");
  assert.equal(supportDiagnostics({ ...input, lastWrite: null }).work.lastSharedSave, "none this session");

  // Anchor health can return a reason from the shared anchor-status.json. Neither that reason nor arbitrary check
  // labels/values belong in copied support text. The authorized on-screen table remains a separate presentation.
  for (const secret of secrets) {
    const privateCheck = supportDiagnostics({
      ...input,
      checks: [
        ["External integrity anchor", secret],
        ["Report server connection", secret],
        [secret, "Available"],
        ["Checked at", secret],
      ],
    });
    assert.ok(!JSON.stringify(privateCheck).includes(secret), "check text must not copy: " + secret);
    assert.deepEqual(privateCheck.checks, {
      "External integrity anchor": "Not confirmed",
      "Report server connection": "Not confirmed",
      "Checked at": "Unavailable",
    });
  }
  const unicode = "é😀";
  const size = supportDiagnostics({ ...input, lastWrite: { ok: true, at: input.lastWrite.at, bytes: unicode.length } }).work.lastSharedSave;
  assert.equal(size.textUnits, 3, "report the retained writer's actual UTF-16 unit count");
  assert.notEqual(size.textUnits, Buffer.byteLength(unicode, "utf8"));
  assert.ok(!Object.hasOwn(size, "bytes"), "do not mislabel string length as request bytes");
  const malformedTime = "2026-12-07T" + "1".repeat(10000) + "Z";
  const times = supportDiagnostics({
    ...input,
    checks: [["Checked at", malformedTime]],
    lastWrite: { ok: true, at: malformedTime },
  });
  assert.equal(times.checks["Checked at"], "Unavailable");
  assert.equal(times.work.lastSharedSave.at, "");
  assert.ok(JSON.stringify(times).length < 2000, "malformed timestamps cannot defeat the bound");

  assert.equal(browserFamily("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70"), "Edge 131");
  assert.equal(browserFamily("Mozilla/5.0 Firefox/133.0"), "Other");
  console.log("PASS support diagnostics: allowlisted bounded fields; planted case content, paths, error text and secrets excluded");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
