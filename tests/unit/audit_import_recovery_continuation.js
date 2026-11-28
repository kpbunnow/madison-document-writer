/* Import recovery must preserve later work in memory and the durable workspace. */
const assert = require("node:assert/strict"),
  { compile } = require("../fixtures/equivalence_harness.cjs");
globalThis.__TEST_BUILD__ = false;
(async () => {
  const {
    createCaseRecovery,
    createDraftPersistence,
    WriterState: s,
  } = await compile('export {createCaseRecovery} from "./case_recovery.js"; export {createDraftPersistence} from "./draft_persistence.js";');
  for (const change of ["none", "note", "cancel", "setup", "failed-refresh", "queued-save", "prior-save"]) {
    const b = {
        format: "madison-draft-recovery",
        version: 1,
        workspace: "a".repeat(32),
        case: "b".repeat(32),
        number: "Import",
        pending: [],
        bundle: { cases: [], docs: [], reinsp: [], events: {}, work: { recordForms: {}, entry: { "lookup-number": "QA-IMPORT" } } },
      },
      row = { workspace: b.workspace, case: b.case, number: b.number },
      writes = [],
      notices = [];
    Object.assign(s, {
      CASES: [{ id: "other_case", number: "QA-OTHER" }],
      DOCS: [{ id: "other_doc", caseId: "other_case", type: "notice", draft: false, items: [] }],
      REINSP: [],
      EVENTS: {},
      PENDING: [],
      WORK: { recordForms: { "other_doc:recordnote": { text: "before" } }, entry: {} },
      RECORD_ATTEMPTS: {},
      SAVE_CHECKPOINTS: {},
      seq: 1,
      state: { screen: "tools", modal: "recovery", acc: null },
      RECOVERY: { selected: b, list: [row] },
      RECOVERY_SELECT_SEQ: 0,
      WORK_PATCH: null,
      LOCAL_SAVE_CHAIN: Promise.resolve(),
      LOCAL_CHANGED: 0,
      LOCAL_SAVE: { ok: true, at: "", saving: false },
      WRITER_ACCESS: true,
      WORKSPACE_RESTORED: true,
    });
    let release;
    const storage = {
      async idbSet(key, value) {
        assert.equal(key, "drafts");
        writes.push(structuredClone(value));
        if (writes.length === 1) return new Promise((resolve) => (release = resolve));
        return change !== "failed-refresh";
      },
    };
    const persistence = createDraftPersistence({
      recordIntegrity: { snapshot: () => [] },
      ...storage,
      captureWork() {},
      updateSaveStatus() {},
      scheduleRecoveryBackup() {},
    });
    const owner = createCaseRecovery({
      hasSetupWork: () => !!s.WORK.entry["lookup-number"] || !!s.state.acc,
      draftBundle: persistence.draftBundle,
      ...storage,
      render() {},
      toast: (text) => notices.push(text),
    });
    assert.equal(owner.validateRecovery(b, row), true);
    let finishPrior;
    if (change === "prior-save") s.LOCAL_SAVE_CHAIN = new Promise((resolve) => (finishPrior = resolve));
    const restoring = owner.restoreRecovery();
    await new Promise(setImmediate);
    if (finishPrior) {
      assert.deepEqual(writes, [], "an older autosave must finish before staging the recovery");
      s.WORK.recordForms["other_doc:recordnote"].text = "later unsaved note";
      finishPrior();
      await new Promise(setImmediate);
      assert.equal(writes[0].work.recordForms["other_doc:recordnote"].text, "later unsaved note");
    }
    assert.equal(typeof release, "function");
    if (change !== "none") s.WORK.recordForms["other_doc:recordnote"].text = "later unsaved note";
    if (change === "cancel") Object.assign(s.state, { screen: "write", modal: "recordnote", docId: "other_doc" });
    if (change === "setup") s.WORK.entry["lookup-number"] = "QA-LATER";
    const queuedSave = change === "queued-save" ? persistence.saveDrafts() : null;
    await new Promise(setImmediate);
    assert.equal(writes.length, 1, "a new autosave must wait for recovery before capturing its snapshot");
    release(true);
    await restoring;
    if (queuedSave) assert.equal(await queuedSave, true);
    assert.equal(s.WORK.recordForms["other_doc:recordnote"].text, change === "none" ? "before" : "later unsaved note");
    assert.equal(s.WORK_PATCH, null, "the save barrier always releases");
    if (change === "failed-refresh") {
      assert.equal(s.WORK.entry["lookup-number"], undefined, "a failed refreshed write cannot install recovered work");
      assert.equal(s.state.modal, "recovery");
      assert.match(notices.at(-1), /Keep this tab open.*backup/);
      continue;
    }
    const last = writes.at(-1);
    assert.deepEqual(last.work.recordForms, s.WORK.recordForms, "the confirmed durable snapshot includes later unrelated work");
    assert.equal(last.cases[0].number, "QA-OTHER");
    if (change === "cancel") {
      assert.equal(s.state.screen, "write");
      assert.equal(s.state.modal, "recordnote");
      assert.equal(s.state.docId, "other_doc");
      assert.deepEqual(last.work.entry, {}, "cancelling removes the staged import from device storage");
    } else if (change === "setup") {
      assert.equal(s.WORK.entry["lookup-number"], "QA-LATER");
      assert.deepEqual(last.work.entry, s.WORK.entry, "new lookup work wins in memory and storage");
      assert.equal(s.state.screen, "tools");
    } else {
      assert.equal(s.WORK.entry["lookup-number"], "QA-IMPORT");
      assert.equal(s.state.screen, "import");
    }
  }
  console.log("PASS seven import recovery continuations: ordinary, later note, cancellation, new lookup, write failure and prior/queued autosaves");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
