/* Malformed business identities must be refused before the real Workspace renderer receives them. */
const assert = require("node:assert/strict"),
  { compile } = require("../fixtures/equivalence_harness.cjs");
(async () => {
  const api = await compile(
      'export {createCaseLoading} from "./case_loading.js";export {createDraftPersistence} from "./draft_persistence.js";export {workspaceQueue} from "./workspace_queue.js";',
    ),
    s = api.WriterState,
    copy = (value) => JSON.parse(JSON.stringify(value)),
    healthy = { id: "healthy", number: "QA-1", date: "2026-11-20", address: "1 TEST ST" },
    valid = { id: "second", number: "QA-2", date: healthy.date, address: "2 TEST ST" },
    reset = () =>
      Object.assign(s, {
        CASES: [copy(healthy)],
        DOCS: [],
        REINSP: [],
        EVENTS: { healthy: [] },
        SAVE_CHECKPOINTS: {},
        PENDING: [],
        RECORD_ATTEMPTS: {},
        seq: 0,
        WORK: { entry: {}, recordForms: { "healthy:note": { text: "Retained current note" } } },
        state: { screen: "cases", modal: null },
      });
  let checks = 0;
  function render() {
    api.workspaceQueue(
      s.CASES.map((k) => ({ k, st: { restrictions: [], current: null } })),
      [],
      {
        recordIntegrity: { status: () => ({ valid: true }) },
        esc: String,
        caseNumberAllowed: () => true,
      },
    );
  }
  for (const field of ["id", "number"]) {
    for (const value of [1, true, {}, ["text"], null, "", { toString: null, valueOf: null }, { toString: 3 }]) {
      reset();
      const before = copy(s),
        original = s.CASES[0],
        notices = [],
        owner = api.createCaseLoading({
          toast: (text) => notices.push(text),
          render,
          saveDrafts: () => assert.fail("no refused-load save"),
          refreshArtifactLocations: () => assert.fail("no refused-load refresh"),
        }),
        file = { format: "madison-case-file", schema: 4, case: { ...valid, [field]: value }, inspectors: [], events: [] };
      assert.doesNotThrow(() => assert.equal(owner.loadCaseFile(JSON.stringify(file)), null));
      assert.deepEqual(copy(s), before);
      assert.equal(s.CASES[0], original);
      assert.match(notices.at(-1), /case.*(number|identity)/);
      checks++;
    }
  }
  for (const value of [1, true, {}, ["text"], null, undefined, ""]) {
    reset();
    const before = copy(s),
      original = s.CASES[0],
      stored = {
        cases: [{ ...valid, id: value }],
        docs: [],
        reinsp: [],
        events: {},
        work: { entry: { unexpected: "not installed" }, recordForms: {} },
      },
      storedBefore = copy(stored),
      owner = api.createDraftPersistence({
        idbGet: async () => copy(stored),
        recordIntegrity: { restore: async () => assert.fail("identity refusal precedes proof installation") },
        project: () => assert.fail("identity refusal precedes projection"),
        render,
        toast: () => assert.fail("no success toast"),
      });
    await assert.rejects(owner.restoreDrafts(), /invalid case identifier.*kept for recovery/i);
    assert.deepEqual(copy(s), before, "malformed required storage cannot partially replace work");
    assert.equal(s.CASES[0], original);
    assert.deepEqual(copy(stored), storedBefore, "stored bytes/data remain recoverable without repair");
    checks++;
  }
  // Retain incomplete legacy working contexts and extra metadata; this is not a new generic recursive ID rule.
  reset();
  const workOnly = api.createDraftPersistence({ idbGet: async () => ({ work: { entry: { number: "unfinished" } } }) });
  await workOnly.restoreDrafts();
  assert.equal(s.WORK.entry.number, "unfinished");
  checks++;
  reset();
  const incomplete = api.createDraftPersistence({
    idbGet: async () => ({ cases: [{ id: "working-case" }], docs: [], reinsp: [], events: {} }),
    recordIntegrity: { restore: async () => {} },
    project() {},
    render() {},
    toast() {},
  });
  await incomplete.restoreDrafts();
  assert.ok(s.CASES.some((k) => k.id === "working-case"));
  checks++;
  reset();
  const owner = api.createCaseLoading({ toast() {}, render, saveDrafts() {}, refreshArtifactLocations() {} }),
    metadata = { format: "madison-case-file", schema: 4, case: { ...valid, extra: { id: 3 } }, inspectors: [], events: [] };
  assert.ok(owner.loadCaseFile(JSON.stringify(metadata)));
  assert.deepEqual(s.CASES.find((k) => k.id === valid.id).extra, { id: 3 });
  checks++;
  console.log(
    "PASS " + checks + " actual case identity type cases: file/Workspace refusal, required-storage retention and legacy/metadata compatibility",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
