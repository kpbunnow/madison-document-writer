/* Every acknowledged refreshed snapshot must include proof changes that occur during its write. */
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  { compile } = require("../fixtures/equivalence_harness.cjs");
globalThis.__TEST_BUILD__ = false;
(async () => {
  const {
    createCaseRecovery,
    createWorkspaceBackup,
    createDraftPersistence,
    initRecordIntegrity,
    WriterState: s,
  } = await compile(
    'export {createCaseRecovery} from "./case_recovery.js";export {createWorkspaceBackup} from "./workspace_backup.js";export {createDraftPersistence} from "./draft_persistence.js";export {initRecordIntegrity} from "./record_integrity.js";',
  );
  const original = JSON.parse(fs.readFileSync("tests/fixtures/reference/integrity-case.json", "utf8")),
    tick = () => new Promise(setImmediate);
  let checked = 0;
  for (const scope of ["import", "case", "workspace"]) {
    for (const change of scope === "import" ? ["proof", "failed-refresh", "cancel-refresh"] : ["cancel-refresh"]) {
      const bundle = {
          cases: scope === "import" ? [] : [structuredClone(original.case)],
          docs: [],
          reinsp: [],
          events: scope === "import" ? {} : { [original.case.id]: structuredClone(original.events) },
          work: { entry: scope === "import" ? { "lookup-number": "QA-IMPORT" } : {}, recordForms: {} },
          integrityRecords: scope === "import" ? [] : [structuredClone(original)],
        },
        backup = {
          format: "madison-draft-recovery",
          version: 1,
          workspace: "a".repeat(32),
          case: "b".repeat(32),
          number: scope === "import" ? "Import" : original.case.number,
          bundle,
          pending: [],
        },
        row = { workspace: backup.workspace, case: backup.case, number: backup.number };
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
        state: { screen: "tools", modal: scope === "workspace" ? "settings" : "recovery" },
        RECOVERY: { selected: backup, list: [row] },
        RECOVERY_SELECT_SEQ: 0,
        WORK_PATCH: null,
        LOCAL_SAVE_CHAIN: Promise.resolve(),
      });
      const integrity = initRecordIntegrity({ store: s });
      assert.equal((await integrity.verify(structuredClone(original))).valid, true);
      const writes = [],
        disk = {},
        notices = [];
      let releaseStage,
        releaseRefresh,
        drafts = 0;
      const storage = {
        IDB_OK: false,
        idbGet: async (key) => disk[key],
        async idbSet(key, value) {
          const snapshot = structuredClone(value);
          writes.push([key, snapshot]);
          if (key === "drafts") {
            drafts++;
            if (drafts === 1)
              await new Promise((resolve) => {
                releaseStage = resolve;
              });
            if (drafts === 2 && change === "failed-refresh") return false;
            if (drafts === 2 && change === "cancel-refresh")
              await new Promise((resolve) => {
                releaseRefresh = resolve;
              });
          }
          disk[key] = snapshot;
          return true;
        },
      };
      const persistence = createDraftPersistence({ recordIntegrity: integrity }),
        services = {
          ...storage,
          recordIntegrity: integrity,
          draftBundle: persistence.draftBundle,
          hasSetupWork: () => !!s.WORK.entry["lookup-number"],
          render() {},
          clearWalk() {},
          helperJSON: async () => {
            throw Error("Synthetic share offline");
          },
          refreshArtifactLocations: async () => {},
          saveDrafts: async () => true,
          toast: (text) => notices.push(text),
        },
        owner = scope === "workspace" ? createWorkspaceBackup(services) : createCaseRecovery(services);
      const restoring =
        scope === "workspace"
          ? owner.restoreWorkspaceBackup({ format: "madison-workspace-backup", version: 2, bundle, pending: [] })
          : owner.restoreRecovery();
      const outcome = restoring.then(
        (value) => ({ value }),
        (error) => ({ error }),
      );
      while (!releaseStage) await tick();
      if (change === "cancel-refresh") s.WORK.entry["lookup-number"] = "QA-LATER";
      const newer = structuredClone(original);
      newer.case.owner = "Synthetic later invalid proof";
      if (change !== "cancel-refresh") assert.equal((await integrity.verify(newer)).valid, false);
      releaseStage();
      if (change === "cancel-refresh") {
        while (!releaseRefresh) await tick();
        assert.equal((await integrity.verify(newer)).valid, false);
        releaseRefresh();
      }
      const settled = await outcome,
        message = settled.error?.message || notices.at(-1) || "";
      assert.equal(s.WORK_PATCH, null);
      assert.equal(integrity.status(original.case).valid, false, "the newer refusal remains live");
      if (change === "failed-refresh") {
        assert.match(message, /Keep this tab open.*backup/);
        assert.equal(s.WORK.entry["lookup-number"], undefined);
        assert.equal(disk.drafts.integrityRecords[0].case.owner, original.case.owner, "a failed write must not be described as current");
      } else {
        assert.equal(disk.drafts.integrityRecords[0].case.owner, newer.case.owner, scope + ": latest proof bytes must be durable");
        if (change === "cancel-refresh") {
          assert.match(message, /Restore cancelled|^$/);
          assert.equal(s.WORK.entry["lookup-number"], "QA-LATER");
          assert.deepEqual(disk.drafts.work, s.WORK);
          assert.deepEqual(s.CASES, []);
          assert.ok(drafts >= 3, "a proof change during refresh requires another acknowledgment");
        } else {
          assert.equal(s.WORK.entry["lookup-number"], "QA-IMPORT");
          assert.ok(drafts >= 2);
        }
      }
      checked++;
    }
  }
  console.log("PASS " + checked + " actual recovery proof-durability continuations across import, case and workspace refreshes");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
