/* Actual backup, draft and proof owners must keep later work across delayed storage/verification. */
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  { compile } = require("../fixtures/equivalence_harness.cjs");
globalThis.__TEST_BUILD__ = false;
(async () => {
  const {
    createWorkspaceBackup,
    createDraftPersistence,
    initRecordIntegrity,
    WriterState: s,
  } = await compile(
    'export {createWorkspaceBackup} from "./workspace_backup.js"; export {createDraftPersistence} from "./draft_persistence.js"; export {initRecordIntegrity} from "./record_integrity.js";',
  );
  const original = JSON.parse(fs.readFileSync("tests/fixtures/reference/integrity-case.json", "utf8"));
  const tick = () => new Promise(setImmediate);
  for (const change of [
    "none",
    "lookup",
    "new-case",
    "cancel",
    "proof-lookup",
    "proof-newer",
    "write-status",
    "write-newer",
    "write-newer-legacy",
    "failed-refresh",
    "queued-save",
    "prior-save",
    "pending-navigation",
  ]) {
    Object.assign(s, {
      CASES: [],
      DOCS: [],
      REINSP: [],
      EVENTS: {},
      PENDING: [],
      SAVE_CHECKPOINTS: {},
      RECORD_ATTEMPTS: {},
      seq: 0,
      WORK: { entry: {}, recordForms: {} },
      state: { screen: "tools", modal: "settings" },
      WORK_PATCH: null,
      LOCAL_SAVE_CHAIN: Promise.resolve(),
      LOCAL_CHANGED: 0,
      LOCAL_SAVE: { ok: true, at: "", saving: false },
      WRITER_ACCESS: true,
      WORKSPACE_RESTORED: true,
    });
    const integrity = initRecordIntegrity({ store: s, kase: (id) => s.CASES.find((k) => k.id === id) }),
      writes = [],
      disk = {};
    let releaseWrite,
      releaseProof,
      releasePending,
      armProof = false,
      holdProof = change.startsWith("proof-"),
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
        async idbSet(key, value) {
          const snapshot = structuredClone(value);
          writes.push([key, snapshot]);
          if (writes.length === 1) {
            await new Promise((resolve) => {
              releaseWrite = resolve;
            });
            armProof = true;
          } else if (key === "drafts" && change === "failed-refresh" && !failed) {
            failed = true;
            return false;
          }
          if (key === "pending" && change === "pending-navigation")
            await new Promise((resolve) => {
              releasePending = resolve;
            });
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
      const owner = createWorkspaceBackup({
        ...storage,
        recordIntegrity: integrity,
        draftBundle: persistence.draftBundle,
        hasSetupWork: () => !!s.WORK.entry["lookup-number"],
        saveDrafts: persistence.saveDrafts,
        render() {},
        refreshArtifactLocations: async () => {},
        toast() {},
      });
      const value = {
        format: "madison-workspace-backup",
        version: 2,
        pending: [],
        bundle: {
          cases: [structuredClone(original.case)],
          docs: [],
          reinsp: [],
          events: { [original.case.id]: structuredClone(original.events) },
          integrityRecords: [structuredClone(original)],
          work: { entry: {}, recordForms: {} },
        },
      };
      if (change === "write-newer-legacy") delete value.bundle.integrityRecords;
      let finishPrior;
      if (change === "prior-save")
        s.LOCAL_SAVE_CHAIN = new Promise((resolve) => {
          finishPrior = resolve;
        });
      const restoring = owner.restoreWorkspaceBackup(value);
      // Attach refusal handling immediately; a cancellation is expected to reject after it saves current work.
      const outcome = restoring.then(
        (result) => ({ result }),
        (error) => ({ error }),
      );
      await tick();
      if (finishPrior) {
        assert.deepEqual(writes, [], "older saves finish before a restore stages its write");
        finishPrior();
      }
      while (!releaseWrite) await tick();
      assert.ok(s.WORK_PATCH instanceof Promise);
      const queued = change === "queued-save" ? persistence.saveDrafts() : null;
      if (["lookup", "failed-refresh", "queued-save"].includes(change)) s.WORK.entry["lookup-number"] = "QA-LATER";
      if (change === "new-case") {
        s.CASES.push({ id: "new_case", number: "QA-LATER" });
        s.EVENTS.new_case = [];
      }
      if (change === "cancel") Object.assign(s.state, { screen: "import", modal: null });
      await tick();
      assert.equal(writes.length, 1, "queued autosaves do not write an older snapshot over recovery");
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
        if (change === "proof-lookup") s.WORK.entry["lookup-number"] = "QA-LATER";
        else {
          const newer = structuredClone(original);
          newer.case.owner = "Synthetic later rewrite";
          assert.equal((await integrity.verify(newer)).valid, false);
        }
        releaseProof();
      }
      if (change === "pending-navigation") {
        while (!releasePending) await tick();
        Object.assign(s.state, { screen: "import", modal: null });
        releasePending();
      }
      const settled = await outcome;
      if (queued) assert.equal(await queued, true);
      assert.equal(s.WORK_PATCH, null, "the barrier releases on success and refusal");
      if (["none", "prior-save", "pending-navigation"].includes(change)) {
        assert.equal(settled.result, true);
        assert.equal(s.CASES[0].number, original.case.number);
        assert.equal(integrity.status(original.case).valid, true);
        assert.deepEqual(disk.drafts.cases, s.CASES);
        if (change === "pending-navigation") assert.equal(s.state.screen, "import", "the post-commit queue write cannot steal later navigation");
        continue;
      }
      assert.ok(settled.error);
      if (change === "failed-refresh") {
        assert.match(settled.error.message, /Keep this tab open.*backup/);
        assert.equal(s.WORK.entry["lookup-number"], "QA-LATER");
        assert.deepEqual(s.CASES, []);
        continue;
      }
      assert.match(settled.error.message, /Restore cancelled/);
      assert.deepEqual(disk.drafts.work, s.WORK, "cancellation saves the latest work, not the staged backup");
      assert.deepEqual(disk.drafts.cases, s.CASES);
      assert.deepEqual(disk.pending, s.PENDING);
      if (change === "write-status") {
        assert.equal(integrity.status(original.case).valid, false, "same proof bytes cannot hide a newer helper refusal");
        assert.deepEqual(disk.drafts.integrityRecords, [original]);
      } else if (change === "proof-newer" || change.startsWith("write-newer")) {
        assert.equal(integrity.status(original.case).valid, false, "a later integrity refusal wins over the older recovery proof");
        assert.equal(disk.drafts.integrityRecords[0].case.owner, "Synthetic later rewrite");
      } else assert.deepEqual(integrity.snapshot(), [], "cancelled recovery installs no proofs");
      if (change === "cancel") assert.equal(s.state.screen, "import");
    } finally {
      crypto.subtle.digest = digest;
    }
  }
  console.log("PASS thirteen workspace backup continuations with actual draft/proof owners, cancellation persistence and prior/queued saves");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
