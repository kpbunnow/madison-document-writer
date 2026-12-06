/* Device draft restore checks the whole stored bundle before applying any of it. A damaged part is refused with the
   workspace unchanged and the stored data kept (startup then stays read-only, as for an invalid case identifier).
   Legacy and incomplete bundles keep their existing meaning, and the real producer's bundle is always accepted. */
const assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs"),
  os = require("node:os"),
  { compile } = require("../fixtures/equivalence_harness.cjs");
const ROOT = path.resolve(__dirname, "../..");
const { checkedTsc } = require(path.join(ROOT, "tools/checked_tsc.cjs"));
const { entries } = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/checked-js.json"), "utf8"));

(async () => {
  assert.ok(entries.includes("app/modules/draft_bundle_checks.js"), "the draft bundle checks are strictly checked");
  const api = await compile(
      'export {createDraftPersistence} from "./draft_persistence.js";export {draftBundleFault} from "./draft_bundle_checks.js";export {initRecordIntegrity} from "./record_integrity.js";',
    ),
    s = api.WriterState,
    copy = (value) => JSON.parse(JSON.stringify(value)),
    current = { id: "current", number: "QA-1" },
    reset = () =>
      Object.assign(s, {
        CASES: [copy(current)],
        DOCS: [],
        REINSP: [],
        EVENTS: { current: [] },
        SAVE_CHECKPOINTS: {},
        PENDING: [],
        RECORD_ATTEMPTS: {},
        seq: 4,
        WORK: { entry: { kept: "current entry" }, recordForms: {} },
        state: { screen: "cases", modal: null, acc: null },
      });
  const healthy = () => ({
    cases: [{ id: "c1", number: "QA-2" }],
    docs: [{ id: "d1", caseId: "c1", type: "notice", draft: true, items: [] }],
    reinsp: [{ id: "r1", caseId: "c1", draft: true, results: {} }],
    events: { c1: [{ id: "e1", at: "2026-12-01T10:00:00Z", type: "created", payload: {} }] },
    work: { entry: { number: "QA-2" }, acc: null, recordForms: {}, walk: { context: "c1|r1" } },
    recordAttempts: { a1: { cid: "c1" } },
    integrityRecords: [],
    checkpoints: { c1: { case: { id: "c1", number: "QA-2" }, events: ["e1"] } },
    seq: 9,
    at: "2026-12-01T10:00:00Z",
  });
  function owner(stored, effects = {}) {
    return api.createDraftPersistence({
      idbGet: async () => stored,
      recordIntegrity: effects.integrity || {
        restore: async () => effects.restore?.(),
        snapshot: () => [],
        validateRestore: api.initRecordIntegrity({}).validateRestore,
      },
      project: () => effects.project?.(),
      render: () => effects.render?.(),
      toast: (text) => effects.toast?.(text),
    });
  }
  let checks = 0;

  // Damaged parts: refused before any change, with the part named and the stored value untouched.
  const damaged = {
    "a damaged working context": [{ work: "text" }, { work: { entry: "text" } }, { work: { recordForms: 3 } }, { work: { walk: 5 } }, { work: [] }],
    "damaged record attempts": [{ recordAttempts: { a1: null } }, { recordAttempts: [{ cid: "c1" }] }, { recordAttempts: { a1: "text" } }],
    "damaged save checkpoints": [
      { checkpoints: { c1: 5 } },
      { checkpoints: { c1: {} } },
      { checkpoints: { c1: { case: { id: "c1" }, events: [1] } } },
      { checkpoints: [] },
    ],
    "a damaged case history": [{ events: { c1: {} } }, { events: "text" }, { events: [[]] }],
    "a damaged document draft": [
      { docs: {} },
      { docs: [null] },
      { docs: [{ caseId: "c1" }] },
      { docs: [{ id: 3 }] },
      { docs: [{ id: " " }] },
      { docs: [{ id: "d1", draft: true, importRule: { cite: false }, items: [null] }] },
    ],
    "damaged integrity records": [{ integrityRecords: {} }, { integrityRecords: "text" }, { integrityRecords: [null] }],
    "a damaged reinspection draft": [{ reinsp: [null] }, { reinsp: "text" }],
    "an invalid case identifier": [{ cases: [null] }, { cases: [{ id: "" }] }],
  };
  // Independent review: each value is consumed during cleanup, indexing, sorting or canonical proof caching.
  const cited = { id: "d1", caseId: "c1", draft: true, importRule: { cite: false }, items: [{ id: "0", cite: true }] };
  damaged["a damaged document draft"].push(
    { docs: [{ ...cited, cits: "abc" }] },
    { docs: [{ ...cited, items: [{ id: "length", cite: true }], cits: "" }] },
    { docs: [{ ...cited, items: [{ id: "length", cite: true }], depositRequests: "" }] },
    { docs: [{ ...cited, items: [{ id: "lastIndex", cite: true }], cits: /damaged/ }] },
    { docs: [{ ...cited, depositRequests: "abc" }] },
    { docs: [{ ...cited, items: [{ id: { toString: null }, cite: true }], cits: {} }] },
  );
  damaged["a damaged case history"].push(
    {
      events: {
        c1: [
          { id: "e1", at: { toString: null } },
          { id: "e2", at: "2026-12-02" },
        ],
      },
    },
    { events: { c1: [{ id: { toString: null }, at: "2026-12-02" }] } },
  );
  damaged["damaged integrity records"].push({ integrityRecords: [{ schema: 4, case: { number: "QA-2" }, note: String.fromCharCode(0xd800) }] });
  for (const [fault, variants] of Object.entries(damaged))
    for (const change of variants) {
      reset();
      const stored = { ...healthy(), ...change },
        storedBefore = copy(stored),
        before = copy(s),
        originalCases = s.CASES,
        fail = () => assert.fail("a refused restore applies nothing");
      if (fault !== "damaged integrity records") assert.equal(api.draftBundleFault(stored), fault);
      await assert.rejects(
        owner(stored, { restore: fail, project: fail, render: fail, toast: fail }).restoreDrafts(),
        (error) => error.message === "Saved workspace contains " + fault + ". Stored data has been kept for recovery.",
      );
      assert.deepEqual(copy(s), before, fault + ": nothing in the workspace changed");
      assert.equal(s.CASES, originalCases);
      assert.deepEqual(copy(stored), storedBefore, fault + ": the stored data is kept as it was");
      checks++;
    }

  // The real producer's bundle is accepted and restores in full.
  reset();
  Object.assign(s, {
    CASES: [{ id: "c1", number: "QA-2" }],
    DOCS: [{ id: "d1", caseId: "c1", type: "notice", draft: true, items: [] }],
    REINSP: [{ id: "r1", caseId: "c1", draft: true, results: {} }],
    EVENTS: { c1: [{ id: "e1", at: "2026-12-01T10:00:00Z", type: "created", payload: {} }] },
    SAVE_CHECKPOINTS: { c1: { case: { id: "c1", number: "QA-2" }, events: ["e1"] } },
    RECORD_ATTEMPTS: { a1: { cid: "c1" } },
    WORK: { entry: { number: "QA-2" }, acc: null, recordForms: { "d1:note": { text: "unsent" } }, walk: { context: "c1|r1" } },
    seq: 9,
  });
  const produced = copy(owner(undefined).draftBundle());
  assert.equal(api.draftBundleFault(produced), "", "the producer's bundle has the shape restore requires");
  reset();
  const toasts = [];
  await owner(produced, { toast: (text) => toasts.push(text) }).restoreDrafts();
  assert.deepEqual(
    s.CASES.map((k) => k.id),
    ["current", "c1"],
  );
  assert.deepEqual(
    [s.DOCS.map((d) => d.id), s.REINSP.map((r) => r.id), s.EVENTS.c1.map((e) => e.id), s.WORK.walk, s.RECORD_ATTEMPTS, s.seq],
    [["d1"], ["r1"], ["e1"], { context: "c1|r1" }, { a1: { cid: "c1" } }, 9],
  );
  assert.deepEqual(s.SAVE_CHECKPOINTS, produced.checkpoints);
  assert.deepEqual(toasts, ["2 unfinished drafts restored from this machine"]);
  checks++;

  // Real integrity owner: malformed classification and failed chains remain read-only; ordinary legacy Unicode works.
  for (const [schema, expected] of [
    [{ toString: null }, false],
    [5, false],
    [4, true],
  ]) {
    reset();
    const integrity = api.initRecordIntegrity({ store: s, kase: (id) => s.CASES.find((k) => k.id === id) }),
      file = { schema, case: { id: "c1", number: "QA-2" }, events: [], note: "José — retained." };
    await owner({ ...healthy(), integrityRecords: [file] }, { integrity }).restoreDrafts();
    assert.equal(integrity.status("QA-2").valid, expected);
    assert.equal(integrity.blocked("c1"), !expected, "a failed cryptographic/metadata verdict is retained read-only");
    assert.equal(s.DOCS[0].id, "d1");
    assert.deepEqual(integrity.snapshot(), [file]);
    checks++;
  }

  // Legacy and absent parts keep their existing meaning.
  for (const value of [undefined, null, "text", 5, []]) {
    reset();
    const before = copy(s);
    await owner(value).restoreDrafts();
    assert.deepEqual(copy(s), before, "a stored value that is not a bundle is ignored");
    checks++;
  }
  reset();
  await owner({ work: { entry: { number: "unfinished" } }, docs: { not: "restored" } }).restoreDrafts();
  assert.equal(s.WORK.entry.number, "unfinished", "a bundle without cases restores only its working context");
  assert.deepEqual(s.WORK.recordForms, {});
  assert.deepEqual(s.DOCS, []);
  checks++;
  reset();
  await owner({
    cases: [{ id: "c1" }],
    work: null,
    recordAttempts: null,
    checkpoints: "legacy",
    events: { c1: [null, { at: "x" }, { id: "e2", at: "2026-12-02T10:00:00Z" }], c2: null },
  }).restoreDrafts();
  assert.deepEqual(s.WORK, { entry: { kept: "current entry" }, recordForms: {} }, "absent parts leave current work alone");
  assert.deepEqual(s.SAVE_CHECKPOINTS, {});
  assert.deepEqual(
    s.EVENTS.c1.map((e) => e.id),
    ["e2"],
    "history entries without an identity are still skipped",
  );
  checks++;

  // The record counter only moves forward, and only to a real number.
  for (const [seq, expected] of [
    [Number.NaN, 4],
    [Number.POSITIVE_INFINITY, 4],
    ["12", 4],
    [2, 4],
    [12, 12],
  ]) {
    reset();
    await owner({ cases: [], seq }).restoreDrafts();
    assert.equal(s.seq, expected, "seq " + String(seq));
    checks++;
  }

  // Legacy cases saved without a number match by identity only; a numbered case still matches its number.
  reset();
  s.CASES.push({ id: "numberless" });
  await owner({
    cases: [{ id: "legacy-a" }, { id: "legacy-b" }, { id: "other-id", number: "QA-1" }, { id: "numberless" }],
  }).restoreDrafts();
  assert.deepEqual(
    s.CASES.map((k) => k.id),
    ["current", "numberless", "legacy-a", "legacy-b"],
  );
  checks++;

  // The check's result is text at its callers.
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "dw-draft-checks-"));
  try {
    const probe = path.join(temporary, "draft-fault-is-text.js");
    fs.writeFileSync(
      probe,
      `// @ts-check\nimport { draftBundleFault } from ${JSON.stringify(path.join(ROOT, "app/modules/draft_bundle_checks.js"))};\n/** @type {string} */\nconst ok = draftBundleFault({});\n/** @type {boolean} */\nconst wrong = draftBundleFault(undefined);\nvoid ok; void wrong;\n`,
    );
    const result = checkedTsc([probe]);
    assert.notEqual(result.status, 0);
    assert.match(result.stdout, /draft-fault-is-text\.js\(6,/, "the wrong use is reported at its own line:\n" + result.stdout);
    assert.equal(result.stdout.match(/error TS/g).length, 1, result.stdout);
    checks++;
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
  console.log("PASS " + checks + " draft restore checks: damaged parts refused whole and kept, legacy bundles and the producer's bundle accepted");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
