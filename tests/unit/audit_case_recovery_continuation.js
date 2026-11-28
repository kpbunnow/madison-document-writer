/* Real individual recovery must refuse stale installation and durably retain later work. */
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  { compile } = require("../fixtures/equivalence_harness.cjs");
globalThis.__TEST_BUILD__ = false;
(async () => {
  const {
    createCaseRecovery,
    createDraftPersistence,
    initRecordIntegrity,
    WriterState: s,
  } = await compile(
    'export {createCaseRecovery} from "./case_recovery.js"; export {createDraftPersistence} from "./draft_persistence.js"; export {initRecordIntegrity} from "./record_integrity.js";',
  );
  const original = JSON.parse(fs.readFileSync("tests/fixtures/reference/integrity-case.json", "utf8")),
    tick = () => new Promise(setImmediate);
  for (const change of [
    "none",
    "note",
    "cancel",
    "history",
    "proof-note",
    "proof-newer",
    "write-status",
    "write-newer",
    "write-newer-legacy",
    "failed-refresh",
    "queued-save",
    "prior-save",
  ]) {
    const b = {
        format: "madison-draft-recovery",
        version: 1,
        workspace: "a".repeat(32),
        case: "b".repeat(32),
        number: original.case.number,
        pending: [],
        bundle: {
          cases: [structuredClone(original.case)],
          docs: [],
          reinsp: [],
          events: { [original.case.id]: structuredClone(original.events) },
          integrityRecords: [structuredClone(original)],
          work: { entry: {}, recordForms: {} },
        },
      },
      row = { workspace: b.workspace, case: b.case, number: b.number };
    Object.assign(s, {
      CASES: [{ id: "other_case", number: "QA-OTHER" }],
      DOCS: [{ id: "other_doc", caseId: "other_case", draft: false, items: [] }],
      REINSP: [],
      EVENTS: {},
      PENDING: [],
      WORK: { entry: {}, recordForms: { "other_doc:recordnote": { text: "before" } } },
      RECORD_ATTEMPTS: {},
      SAVE_CHECKPOINTS: {},
      seq: 1,
      state: { screen: "tools", modal: "recovery" },
      RECOVERY: { selected: b, list: [row] },
      RECOVERY_SELECT_SEQ: 0,
      WORK_PATCH: null,
      LOCAL_SAVE_CHAIN: Promise.resolve(),
      LOCAL_CHANGED: 0,
      LOCAL_SAVE: { ok: true, at: "", saving: false },
      WRITER_ACCESS: true,
      WORKSPACE_RESTORED: true,
    });
    if (change === "write-newer-legacy") delete b.bundle.integrityRecords;
    const integrity = initRecordIntegrity({ store: s, kase: (id) => s.CASES.find((k) => k.id === id) }),
      disk = {},
      writes = [],
      notices = [];
    let releaseWrite,
      releaseProof,
      armProof = false,
      holdProof = change.startsWith("proof-"),
      draftWrites = 0,
      failed = false;
    const digest = crypto.subtle.digest;
    crypto.subtle.digest = async function (...args) {
      if (armProof && holdProof) {
        holdProof = false;
        await new Promise((resolve) => {
          releaseProof = resolve;
        });
      }
      return digest.apply(this, args);
    };
    try {
      if (change === "write-status") assert.equal((await integrity.verify(structuredClone(original))).valid, true);
      const storage = {
        IDB_OK: false,
        idbGet: async (key) => disk[key],
        async idbSet(key, value) {
          const snapshot = structuredClone(value);
          writes.push([key, snapshot]);
          if (key === "drafts") draftWrites++;
          if (writes.length === 1) {
            await new Promise((resolve) => {
              releaseWrite = resolve;
            });
            armProof = true;
          } else if (key === "drafts" && draftWrites > 1 && change === "failed-refresh" && !failed) {
            failed = true;
            return false;
          }
          disk[key] = snapshot;
          return true;
        },
      };
      const persistence = createDraftPersistence({
        ...storage,
        recordIntegrity: integrity,
        captureWork() {},
        updateSaveStatus() {},
        scheduleRecoveryBackup() {},
      });
      const owner = createCaseRecovery({
        ...storage,
        recordIntegrity: integrity,
        draftBundle: persistence.draftBundle,
        helperJSON: async () => {
          throw Error("Synthetic share offline");
        },
        clearWalk() {},
        render() {},
        refreshArtifactLocations: async () => {},
        toast: (text) => notices.push(text),
      });
      let finishPrior;
      if (change === "prior-save")
        s.LOCAL_SAVE_CHAIN = new Promise((resolve) => {
          finishPrior = resolve;
        });
      const restoring = owner.restoreRecovery();
      await tick();
      if (finishPrior) {
        assert.deepEqual(writes, []);
        finishPrior();
      }
      while (!releaseWrite) await tick();
      assert.ok(s.WORK_PATCH instanceof Promise);
      const queued = change === "queued-save" ? persistence.saveDrafts() : null;
      if (["note", "failed-refresh", "queued-save"].includes(change)) s.WORK.recordForms["other_doc:recordnote"] = { text: "later unsaved note" };
      if (change === "cancel") Object.assign(s.state, { screen: "write", modal: "recordnote", docId: "other_doc" });
      if (change === "history") {
        s.CASES.push(structuredClone(original.case));
        s.EVENTS[original.case.id] = [
          ...structuredClone(original.events),
          { id: "later_note", type: "record.note", at: "2026-11-28T20:00:00Z", payload: { text: "new confirmed note" } },
        ];
      }
      await tick();
      assert.equal(writes.length, 1, "queued autosave snapshots wait for recovery");
      if (change === "write-status") {
        assert.equal((await integrity.verify(structuredClone(original), { valid: false, label: "Synthetic later anchor refusal" })).valid, false);
      }
      if (change.startsWith("write-newer")) {
        const newer = structuredClone(original);
        newer.case.owner = "Synthetic later rewrite";
        assert.equal((await integrity.verify(newer)).valid, false);
      }
      releaseWrite();
      if (change.startsWith("proof-")) {
        while (!releaseProof) await tick();
        if (change === "proof-note") s.WORK.recordForms["other_doc:recordnote"] = { text: "later unsaved note" };
        else {
          const newer = structuredClone(original);
          newer.case.owner = "Synthetic later rewrite";
          assert.equal((await integrity.verify(newer)).valid, false);
        }
        releaseProof();
      }
      await restoring;
      if (queued) assert.equal(await queued, true);
      assert.equal(s.WORK_PATCH, null);
      if (["none", "prior-save"].includes(change)) {
        assert.match(notices.at(-1), /No document was issued/);
        assert.equal(s.CASES.length, 2);
        assert.equal(integrity.status(original.case).valid, true);
        assert.deepEqual(disk.drafts.cases, s.CASES);
        continue;
      }
      if (change === "failed-refresh") {
        assert.match(notices.at(-1), /Keep this tab open.*backup/);
        assert.equal(s.WORK.recordForms["other_doc:recordnote"].text, "later unsaved note");
        assert.equal(s.CASES.length, 1);
        continue;
      }
      assert.match(notices.at(-1), /Restore cancelled/);
      assert.deepEqual(disk.drafts.work, s.WORK);
      assert.deepEqual(disk.drafts.cases, s.CASES);
      assert.deepEqual(disk.drafts.events[original.case.id] || [], s.EVENTS[original.case.id] || []);
      assert.deepEqual(disk.pending, s.PENDING);
      if (change === "write-status") {
        assert.equal(integrity.status(original.case).valid, false, "same proof bytes cannot hide a newer helper refusal");
        assert.deepEqual(disk.drafts.integrityRecords, [original]);
      } else if (change === "proof-newer" || change.startsWith("write-newer")) {
        assert.equal(integrity.status(original.case).valid, false);
        assert.equal(disk.drafts.integrityRecords[0].case.owner, "Synthetic later rewrite");
      } else assert.deepEqual(integrity.snapshot(), [], "stale recovery cannot install its proof");
      if (change === "cancel") {
        assert.equal(s.state.screen, "write");
        assert.equal(s.state.modal, "recordnote");
      }
      if (["note", "proof-note", "queued-save"].includes(change)) assert.equal(s.WORK.recordForms["other_doc:recordnote"].text, "later unsaved note");
      if (change === "history") assert.equal(s.EVENTS[original.case.id].at(-1).payload.text, "new confirmed note");
    } finally {
      crypto.subtle.digest = digest;
    }
  }
  console.log("PASS twelve individual recovery continuations with current notes/history/navigation, proof priority and prior/queued saves");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
