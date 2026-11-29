/* Distinct case numbers cannot share the live identity used for routing, event lists and exports. */
const assert = require("node:assert/strict"),
  { compile } = require("../fixtures/equivalence_harness.cjs");
(async () => {
  const api = await compile('export {createCaseLoading} from "./case_loading.js";export {caseFile} from "./case_records.js";'),
    s = api.WriterState,
    copy = (x) => JSON.parse(JSON.stringify(x)),
    file = (number, id, withEvents = true) => ({
      format: "madison-case-file",
      schema: 4,
      case: { id, number: "QA-" + number, address: number + " TEST ST", owner: "Synthetic owner " + number, date: "2026-11-20", inspectorId: "i4" },
      inspectors: [],
      events: withEvents
        ? [
            {
              id: "event" + number,
              type: "notice.issued",
              at: "2026-11-20T12:00:00Z",
              by: "i4",
              payload: {
                snapshot: { id: "document" + number, caseId: id, type: "notice", items: [] },
              },
            },
          ]
        : [],
    }),
    reset = () =>
      Object.assign(s, {
        CASES: [],
        DOCS: [],
        REINSP: [],
        EVENTS: {},
        SAVE_CHECKPOINTS: {},
        WORK: { entry: {}, recordForms: {} },
        seq: 0,
        state: { screen: "cases", modal: null },
      });
  let checked = 0;
  for (const isSaved of [true, false]) {
    for (const withEvents of [true, false]) {
      reset();
      const calls = [],
        owner = api.createCaseLoading({
          toast: (text) => calls.push(["toast", text]),
          render: () => calls.push(["render"]),
          saveDrafts: () => calls.push(["save"]),
          refreshArtifactLocations: () => calls.push(["refresh"]),
        }),
        first = owner.loadCaseFile(JSON.stringify(file(1, "shared-id"))),
        document = s.DOCS[0],
        before = copy(s),
        rosterSize = api.INSPECTORS.length,
        incoming = file(2, "shared-id", withEvents);
      incoming.inspectors.push({ id: "unaccepted-inspector", name: "Synthetic rejected metadata" });
      calls.length = 0;
      assert.equal(owner.loadCaseFile(JSON.stringify(incoming), isSaved), null);
      assert.deepEqual(copy(s), before, "refusal preserves all existing live state");
      assert.equal(s.CASES[0], first, "no rollback clone replaces a valid live case");
      assert.equal(s.DOCS[0], document);
      assert.equal(api.INSPECTORS.length, rosterSize);
      assert.equal(api.caseFile(first.id).case.number, "QA-1");
      assert.deepEqual(api.caseFile(first.id).events, file(1, "shared-id").events);
      assert.equal(calls.length, 1, "refusal neither renders, autosaves nor refreshes artifacts");
      assert.match(calls[0][1], /another loaded case uses its identifier/);
      checked++;
    }
    reset();
    const owner = api.createCaseLoading({ toast() {}, render() {}, saveDrafts() {}, refreshArtifactLocations() {} }),
      first = owner.loadCaseFile(JSON.stringify(file(1, "shared-id"))),
      second = owner.loadCaseFile(JSON.stringify(file(2, "local-id", false))),
      incoming = file(2, "shared-id");
    assert.equal(owner.loadCaseFile(JSON.stringify(incoming), isSaved), second, "same-number import retains its established local alias");
    assert.deepEqual(
      s.CASES.map((c) => c.id),
      ["shared-id", "local-id"],
    );
    assert.deepEqual(api.caseFile(first.id).events, file(1, "shared-id").events);
    assert.deepEqual(api.caseFile(second.id).events, file(2, "local-id").events);
    assert.equal(second.number, "QA-2");
    checked++;
  }
  console.log(
    "PASS " + checked + " actual case-identity cases: no cross-case history mixing, no refused-load effects, and retained saved/held aliases",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
