/* Record identifiers remain literal keys, including names inherited by ordinary JavaScript objects. */
const assert = require("node:assert/strict"),
  { spawnSync } = require("node:child_process"),
  { compile } = require("../fixtures/equivalence_harness.cjs");
(async () => {
  const api = await compile(
    'export {caseFileFault} from "./case_file_rules.js";export {replayEvents,summarizeRecord} from "./case_projection.js";export {mergeCaseEvents,project} from "./case_records.js";export {createDraftPersistence} from "./draft_persistence.js";',
  );
  const copy = (value) => JSON.parse(JSON.stringify(value)),
    k = { id: "case", number: "QA-IDENTIFIERS", address: "1 TEST ST", owner: "SYNTHETIC", date: "2026-11-20", inspectorId: "i4" },
    file = (events) => ({ format: "madison-case-file", schema: 4, case: copy(k), inspectors: [], events }),
    issued = (eventId, docId, type = "notice", num = "B123") => ({
      id: eventId,
      type: type + ".issued",
      at: "2026-11-20T12:00:00Z",
      by: "i4",
      payload: {
        snapshot: {
          id: docId,
          caseId: k.id,
          type,
          mailed: "2026-11-20",
          items: [{ id: "item", no: "1", sections: [], text: "Synthetic", cite: type === "citation" }],
          cits: { item: { num, amount: "100" } },
        },
      },
    }),
    mirrorCases = [],
    summary = (events) => {
      const record = file(events),
        result = api.summarizeRecord(record, { inspectors: api.INSPECTORS, cases: [k], integrity: {}, build: "synthetic", written: "2026-11-20" });
      mirrorCases.push({ file: record, summary: result });
      return result;
    },
    reset = () =>
      Object.assign(api.WriterState, {
        CASES: [copy(k)],
        DOCS: [],
        REINSP: [],
        EVENTS: { case: [] },
        SAVE_CHECKPOINTS: {},
        seq: 0,
        WORK: { entry: {}, recordForms: {} },
        RECORD_ATTEMPTS: {},
        state: { screen: "cases" },
      });
  let checked = 0;
  for (const id of ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf", "toLocaleString", "ordinary"]) {
    const event = issued(id, "document");
    assert.equal(api.caseFileFault(file([event])), "", "a first event is not a duplicate: " + id);
    assert.match(api.caseFileFault(file([event, copy(event)])), /two events share an id/);
    checked++;

    const unwithdrawn = issued("event", id),
      original = copy(unwithdrawn);
    assert.equal(api.caseFileFault(file([unwithdrawn])), "");
    assert.equal(api.replayEvents([unwithdrawn]).documents[0].void, undefined, "withdrawal needs a recorded event: " + id);
    const withdrawal = {
        id: "withdrawal",
        type: "document.voided",
        at: "2026-11-21T12:00:00Z",
        by: "i4",
        payload: { docId: id, reason: "Synthetic withdrawal" },
      },
      replayed = api.replayEvents([unwithdrawn, withdrawal]);
    assert.equal(replayed.documents[0].void.reason, "Synthetic withdrawal");
    assert.equal(replayed.documents[0].void.at, withdrawal.at);
    assert.deepEqual(unwithdrawn, original, "replay leaves issued input unchanged");
    checked++;

    reset();
    assert.equal(api.mergeCaseEvents(k, file([event])), 1);
    assert.deepEqual(api.WriterState.EVENTS.case, [event]);
    assert.equal(api.mergeCaseEvents(k, file([copy(event)])), 0, "repeated imports remain idempotent");
    const conflicting = copy(event);
    conflicting.payload.snapshot.items[0].text = "Conflicting retained text";
    assert.throws(() => api.mergeCaseEvents(k, file([conflicting])), /Conflicting content/);
    assert.deepEqual(api.WriterState.EVENTS.case, [event]);
    checked++;

    reset();
    const stored = { cases: [copy(k)], events: { case: [copy(event)] }, docs: [], reinsp: [] };
    const drafts = api.createDraftPersistence({
      idbGet: async () => copy(stored),
      recordIntegrity: { restore: async () => {} },
      project: api.project,
      render() {},
      toast() {},
    });
    await drafts.restoreDrafts();
    assert.deepEqual(api.WriterState.EVENTS.case, [event], "restoration retains the event: " + id);
    assert.equal(api.WriterState.DOCS.length, 1);
    await drafts.restoreDrafts();
    assert.equal(api.WriterState.EVENTS.case.length, 1);
    assert.equal(api.WriterState.DOCS.length, 1);
    assert.deepEqual(stored.events.case, [event]);
    checked++;

    const citation = issued("citation-event", "citation", "citation", id),
      report = summary([citation]);
    assert.equal(report.citations.length, 1, "a citation number is not a built-in property: " + id);
    assert.equal(report.citations[0].num, id);
    const sameNumber = issued("second-citation", "second-document", "citation", id);
    assert.equal(summary([citation, sameNumber]).citations.length, 1, "ordinary number deduplication remains");
    checked++;

    const visit = {
      id: "visit-event",
      type: "reinspection.recorded",
      at: "2026-11-21T12:00:00Z",
      by: "i4",
      payload: {
        reinspection: { id, caseId: k.id, sourceDocId: "document", date: "2026-11-21", results: { item: { oc: "corrected", on: "2026-11-21" } } },
      },
    };
    assert.equal(api.caseFileFault(file([issued("notice-event", "document"), visit])), "");
    const visited = summary([issued("notice-event", "document"), visit]);
    assert.equal(visited.visits.length, 1, "a visit is not superseded without recorded replacement: " + id);
    assert.deepEqual(visited.visits[0].results, [{ no: "1", oc: "corrected" }]);
    checked++;
  }
  const mirror = spawnSync(
    process.env.PYTHON || "python3",
    [
      "-c",
      [
        "import json,sys",
        "sys.path.insert(0, 'helper')",
        "import case_projection as cp",
        "cases=json.load(sys.stdin)",
        "for case in cases:",
        "    assert cp.json_text(cp.reportable(case['summary'])) == cp.json_text(cp.projected(case['file'])[0]), case['file']['events']",
        "print('PASS',len(cases),'independent helper/browser projections')",
      ].join("\n"),
    ],
    { input: JSON.stringify(mirrorCases), encoding: "utf8" },
  );
  assert.equal(mirror.status, 0, mirror.stdout + mirror.stderr + String(mirror.error || ""));
  process.stdout.write(mirror.stdout);
  console.log("PASS " + checked + " actual record identifier cases: validation, recorded withdrawals, imports, restoration, citations and visits");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
