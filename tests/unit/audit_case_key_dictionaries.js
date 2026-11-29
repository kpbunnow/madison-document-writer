/* Literal case IDs must survive live dictionaries, checkpoints, device snapshots and shared-save requests. */
const assert = require("node:assert/strict"),
  { compile } = require("../fixtures/equivalence_harness.cjs");
globalThis.__TEST_BUILD__ = false;
(async () => {
  const api = await compile(
      'export {createCaseLoading} from "./case_loading.js";export {caseFile,project,mergeCaseEvents,caseNumberAllowed,rememberSaved} from "./case_records.js";export {eventsFor,checkpointFor} from "./writer_queries.js";export {createDraftPersistence} from "./draft_persistence.js";export {createAutomaticRecovery} from "./automatic_recovery.js";export {createCaseWorkspaceActions} from "./case_workspace_actions.js";export {createSharedCaseStorage} from "./shared_case_storage.js";',
    ),
    s = api.WriterState,
    copy = (value) => JSON.parse(JSON.stringify(value)),
    reset = () =>
      Object.assign(s, {
        CASES: [],
        DOCS: [],
        REINSP: [],
        EVENTS: {},
        SAVE_CHECKPOINTS: {},
        PENDING: [],
        RECORD_ATTEMPTS: {},
        WORK: { entry: {}, recordForms: {} },
        state: { screen: "cases", modal: null },
        seq: 0,
      });
  let checked = 0;
  for (const id of ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf", "toLocaleString", "ordinary"]) {
    const k = { id, number: "QA-CASE", address: "1 TEST ST", owner: "SYNTHETIC OWNER", date: "2026-11-20", inspectorId: "i4" },
      event = {
        id: "event",
        type: "notice.issued",
        at: "2026-11-20T12:00:00Z",
        by: "i4",
        payload: {
          snapshot: { id: "document", caseId: id, type: "notice", items: [{ id: "item", no: "1", sections: [], text: "Synthetic" }] },
        },
      },
      file = { format: "madison-case-file", schema: 4, case: k, inspectors: [], events: [event] },
      notices = [],
      loading = api.createCaseLoading({ toast: (text) => notices.push(text), render() {}, saveDrafts() {}, refreshArtifactLocations() {} });
    reset();
    const loaded = loading.loadCaseFile(JSON.stringify(file));
    assert.ok(loaded, id + ": " + notices.join("; "));
    assert.equal(loaded.id, id);
    assert.equal(loading.loadCaseFile(JSON.stringify(file)), loaded);
    assert.deepEqual(api.eventsFor(id), [event]);
    assert.equal(Object.hasOwn(s.EVENTS, id), true);
    assert.equal(Object.getPrototypeOf(s.EVENTS), Object.prototype);
    assert.equal(Object.hasOwn(s.SAVE_CHECKPOINTS, id), true);
    assert.equal(Object.getPrototypeOf(s.SAVE_CHECKPOINTS), Object.prototype);
    assert.deepEqual(api.checkpointFor(id).events, [event.id]);
    assert.equal(api.caseFile(id).case.id, id);
    assert.deepEqual(api.caseFile(id).events, [event]);
    checked++;

    const persistence = api.createDraftPersistence({ recordIntegrity: { snapshot: () => [], restore: async () => {} } }),
      stored = copy(persistence.draftBundle());
    assert.equal(Object.hasOwn(stored.events, id), true, "device export keeps every case ID");
    assert.deepEqual(stored.events[id], [event]);
    assert.equal(Object.getPrototypeOf(stored.events), Object.prototype);
    reset();
    const restore = api.createDraftPersistence({
      idbGet: async () => copy(stored),
      recordIntegrity: { restore: async () => {} },
      project: api.project,
      render() {},
      toast() {},
    });
    await restore.restoreDrafts();
    await restore.restoreDrafts();
    assert.deepEqual(api.eventsFor(id), [event]);
    assert.equal(s.DOCS.length, 1);
    assert.equal(s.DOCS[0].caseId, id);
    assert.equal(Object.hasOwn(s.SAVE_CHECKPOINTS, id), true);
    assert.equal(Object.getPrototypeOf(s.EVENTS), Object.prototype);
    assert.equal(Object.getPrototypeOf(s.SAVE_CHECKPOINTS), Object.prototype);
    checked++;

    reset();
    assert.ok(loading.loadCaseFile(JSON.stringify(file), false));
    assert.equal(api.checkpointFor(id), undefined, "held imports do not manufacture a saved checkpoint");
    assert.equal(Object.hasOwn(s.SAVE_CHECKPOINTS, id), false);
    const actions = api.createCaseWorkspaceActions({});
    assert.equal(actions.caseUnsaved(s.CASES[0]), "issued documents never written to the share");
    const recovery = api.createAutomaticRecovery({ draftBundle: persistence.draftBundle, RECOVERY_WORKSPACE: "a".repeat(32) }),
      backup = recovery.recoverySnapshot(id, "b".repeat(32));
    assert.equal(Object.hasOwn(backup.bundle.checkpoints, id), true);
    assert.equal(backup.bundle.checkpoints[id], null);
    assert.deepEqual(backup.bundle.events[id], [event]);
    checked++;

    s.CASEDIR = { helper: true };
    let request;
    const shared = api.createSharedCaseStorage({
      recordIntegrity: { status: () => ({ valid: true }) },
      COMMITTED: new Map(),
      helperJSON: async (url, body) => {
        assert.equal(url, "/cases/save");
        request = copy(body);
        return { name: "case.json", revision: "synthetic", file: copy(file) };
      },
      mergeCaseEvents: api.mergeCaseEvents,
      project: api.project,
    });
    assert.equal((await shared.writeToFolder("case.json", JSON.stringify(file))).ok, true);
    assert.ok(request);
    assert.equal(request.baseCase, null, "an inherited property is not a saved comparison baseline");
    assert.equal(request.file.case.id, id);
    assert.deepEqual(request.file.events, [event]);
    checked++;

    reset();
    const legacy = { ...k, number: "QA LEGACY" };
    s.CASES = [legacy];
    assert.equal(api.caseNumberAllowed(legacy), false, "missing checkpoint must not grant legacy-number eligibility");
    api.rememberSaved(legacy, { ...file, case: legacy, events: [] });
    assert.equal(api.caseNumberAllowed(legacy), true, "an actual saved legacy baseline remains supported");
    assert.equal(Object.hasOwn(s.SAVE_CHECKPOINTS, id), true);
    checked++;
  }
  console.log(
    "PASS " + checked + " actual case-key cases: load/export, device restore, held-import recovery, shared baseline and legacy eligibility",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
