/* Supported retained item identities must survive worksheet and correction result dictionaries. */
const assert = require("node:assert/strict"),
  { JSDOM } = require("jsdom"),
  { compile } = require("../fixtures/equivalence_harness.cjs");
(async () => {
  const api = await compile(
      'export {createCorrectionUI} from "./correction_ui.js";export {createCorrectionPreparation} from "./correction_preparation.js";export {createCorrectionEvents} from "./correction_events.js";export {createReinspection} from "./reinspection.js";export {createReinspectionEntry} from "./reinspection_entry.js";export {recordRemaining} from "./reinspection_batch.js";',
    ),
    s = api.WriterState,
    copy = (value) => JSON.parse(JSON.stringify(value)),
    failures = [];
  let checks = 0;
  const own = (key, value) => ({ [key]: value }),
    result = () => ({ oc: "none", on: "2026-11-20", note: "Original note", due: "2026-12-20" }),
    prepare = api.createCorrectionPreparation({}),
    services = { authoring: { scheduleDraftSave() {} }, ui: { renderKeep() {}, render() {} } },
    recorder = api.createReinspection(services);
  function reset(key) {
    const source = {
        id: "source",
        caseId: "case",
        type: "extension",
        fromReinspId: "visit",
        inspDate: "2026-11-20",
        inspTime: "12:00",
        items: [{ id: "followup", srcItemId: key, no: "1", note: "Original note", due: "2026-12-20" }],
      },
      visit = {
        id: "visit",
        caseId: "case",
        sourceDocId: "initial",
        eventId: "visit-event",
        date: source.inspDate,
        time: source.inspTime,
        results: own(key, result()),
      },
      draft = { ...copy(source), id: "correction", draft: true, correction: { targetId: source.id, outcomes: {} } };
    Object.assign(s, {
      CASES: [{ id: "case", number: "QA-RESULT", date: "2026-11-10", inspectorId: "i4" }],
      DOCS: [source, draft],
      REINSP: [visit],
      EVENTS: { case: [] },
      WORK: { entry: {}, recordForms: {}, walk: null },
      state: { screen: "reinspect", docId: draft.id, reinspId: visit.id, riWalk: false, riWalkSkipped: [] },
    });
    return { source, visit, draft };
  }
  async function check(label, action) {
    checks++;
    try {
      await action();
    } catch (error) {
      failures.push(label + ": " + error.message);
    }
  }
  for (const key of ["__proto__", "constructor", "toString", "hasOwnProperty", "valueOf", "toLocaleString", "ordinary"]) {
    await check(key + " correction visit patch", () => {
      const { source, visit, draft } = reset(key),
        before = copy({ source, visit });
      draft.items[0].note = "Corrected observed note";
      const patch = prepare.correctionVisitPatch(draft);
      assert.ok(patch, "changed observation must not disappear");
      assert.equal(Object.hasOwn(patch.results, key), true);
      assert.equal(copy(patch).results[key].note, draft.items[0].note);
      assert.equal(Object.getPrototypeOf(patch.results), Object.prototype);
      assert.deepEqual({ source, visit }, before);
    });
    await check(key + " absent outcome is not inherited", () => {
      const { source, visit, draft } = reset("root");
      source.items[0].id = key;
      draft.items[0].id = key;
      draft.items[0].note = "Changed note";
      const patch = prepare.correctionVisitPatch(draft);
      assert.equal(patch.results.root.oc, "none");
      assert.equal(copy(patch).results.root.oc, "none");
      assert.equal(visit.results.root.oc, "none");
    });
    await check(key + " explicit correction outcome", () => {
      const { source, draft } = reset("root");
      source.items[0].id = key;
      draft.items[0].id = key;
      api
        .createCorrectionEvents({ saveDrafts() {}, render() {} })
        .changeCorrection({ target: { id: "", dataset: { correctionOutcome: key }, value: "noaccess" } });
      assert.equal(Object.hasOwn(draft.correction.outcomes, key), true);
      assert.equal(copy(draft).correction.outcomes[key], "noaccess");
      assert.equal(prepare.correctionVisitPatch(draft).results.root.oc, "noaccess");
      assert.equal(Object.getPrototypeOf(draft.correction.outcomes), Object.prototype);
    });
    await check(key + " record worksheet outcome", () => {
      const { source, visit } = reset(key);
      s.DOCS = [{ ...source, id: "initial", fromReinspId: undefined, items: [{ ...source.items[0], id: key }] }];
      visit.draft = true;
      visit.results = {};
      assert.equal(recorder.recordReinspectionOutcome(key, "none"), true);
      assert.equal(Object.hasOwn(visit.results, key), true);
      assert.equal(copy(visit).results[key].oc, "none");
      assert.equal(Object.getPrototypeOf(visit.results), Object.prototype);
      assert.equal(recorder.recordReinspectionOutcome(key, "none"), false, "same outcome remains a no-op");
    });
    await check(key + " carried worksheet result", () => {
      const { source } = reset(key);
      s.DOCS = [
        {
          ...source,
          type: "notice",
          fromReinspId: undefined,
          items: [
            { id: key, no: "1", done: true, doneOn: "2026-11-19" },
            { id: "open", no: "2" },
          ],
        },
      ];
      s.REINSP = [];
      api
        .createReinspectionEntry({
          snow: { isCase: () => false },
          recordIntegrity: { blocked: () => false },
          clearWalk() {},
          unissuedVisitFor: () => null,
          sourceDocFor: () => s.DOCS[0],
          uid: () => "new-visit",
          today: new Date("2026-11-20T12:00:00Z"),
          saveDrafts() {},
          render() {},
          toast: (text) => assert.fail(text),
        })
        .startReinspection("case");
      const created = s.REINSP[0];
      assert.equal(Object.hasOwn(created.results, key), true);
      assert.equal(copy(created).results[key].carried, true);
      assert.equal(created.results[key].oc, "corrected");
      assert.equal(created.results[key].on, "2026-11-19");
      assert.equal(Object.getPrototypeOf(created.results), Object.prototype);
    });
    await check(key + " displayed correction outcome", () => {
      const { source, draft } = reset("root");
      source.items[0].id = key;
      draft.items[0].id = key;
      Object.assign(draft.correction, { case: {}, reason: "Synthetic correction", actionDate: "2026-11-20" });
      globalThis.__TEST_BUILD__ = false;
      const ui = api.createCorrectionUI({ today: new Date("2026-11-20T12:00:00Z"), correctionTypeAllowed: () => false, correctionChanges: () => [] }),
        selected = () => JSDOM.fragment(ui.correctionPanel(draft)).querySelector("select[data-correction-outcome]").value;
      assert.equal(selected(), "none", "no choice must display the actual recorded outcome");
      draft.correction.outcomes = own(key, "noaccess");
      assert.equal(selected(), "noaccess", "an own explicit selection remains visible");
    });
    await check(key + " batch undo retains prior details", () => {
      const { source, visit } = reset(key);
      s.DOCS = [{ ...source, id: "initial", items: [{ ...source.items[0], id: key }] }];
      visit.draft = true;
      visit.results = own(key, { note: "Prior draft note" });
      let undo;
      const count = api.recordRemaining(
        {
          recordReinspectionOutcome: recorder.recordReinspectionOutcome,
          toastUndo: (_, action) => {
            undo = action;
          },
          saveDrafts() {},
          render() {},
        },
        "none",
      );
      assert.equal(count, 1);
      assert.equal(copy(visit).results[key].oc, "none");
      undo();
      assert.deepEqual(copy(visit).results[key], { note: "Prior draft note" });
      assert.equal(Object.getPrototypeOf(visit.results), Object.prototype);
    });
  }
  if (failures.length) console.error(failures.join("\n"));
  assert.deepEqual(failures, [], "all retained item identities must round-trip without changing result-map prototypes");
  console.log("PASS " + checks + " actual retained visit-result keys: corrections, explicit outcomes, worksheet recording, carries and batch undo");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
