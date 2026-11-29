/* Real catalog/draft/integrity owners must not install a stale replacement after a delayed device write. */
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  { compile } = require("../fixtures/equivalence_harness.cjs");
globalThis.__TEST_BUILD__ = false;
(async () => {
  const api = await compile(
      'export {createLanguageCatalog} from "./language_catalog.js";export {createDraftPersistence} from "./draft_persistence.js";export {initRecordIntegrity} from "./record_integrity.js";',
    ),
    s = api.WriterState,
    original = JSON.parse(fs.readFileSync("tests/fixtures/reference/integrity-case.json", "utf8")),
    tick = () => new Promise(setImmediate),
    copy = (x) => structuredClone(x);
  let checked = 0;
  for (const scope of ["shared", "patch"]) {
    for (const change of [
      "ordinary",
      "note",
      "navigation",
      "history",
      "case-edit",
      "proof",
      "same-proof",
      "failed-refresh",
      "refresh-proof",
      "queued-save",
      "older-save",
      "changed-before-write",
    ]) {
      const k = { id: "case", number: "QA-SHARED", address: "1 TEST ST", owner: "Local owner", date: "2026-11-20", inspectorId: "i4" },
        other = { ...k, id: "other", number: "QA-OTHER" },
        fresh = { format: "madison-case-file", schema: 4, case: { ...k, owner: "Shared owner" }, inspectors: [], events: [] };
      Object.assign(s, {
        CASES: [k, other],
        DOCS: [{ id: "otherdoc", caseId: "other", type: "notice", draft: true, items: [] }],
        REINSP: [],
        EVENTS: { case: [], other: [] },
        PENDING: [],
        SAVE_CHECKPOINTS: {},
        RECORD_ATTEMPTS: {},
        seq: 0,
        WORK: { entry: {}, recordForms: { "otherdoc:note": { text: "Earlier note" } } },
        state: { screen: "cases", modal: "shared-change" },
        PREFLIGHT_CONFLICT: { cid: k.id, file: copy(fresh) },
        CASEDIR: { helper: true },
        WORK_PATCH: null,
        LOCAL_SAVE_CHAIN: Promise.resolve(),
        LOCAL_CHANGED: 0,
        LOCAL_SAVE: { ok: true, at: "before", saving: false },
        WRITER_ACCESS: true,
        WORKSPACE_RESTORED: true,
        WRITER_READY: true,
        DIRTY: true,
      });
      const integrity = api.initRecordIntegrity({ store: s });
      assert.equal((await integrity.verify(copy(original))).valid, true);
      const disk = {},
        notices = [],
        writes = [];
      let releaseStage,
        releaseRefresh,
        releaseOlder,
        saved = 0;
      const storage = {
        async idbSet(key, value) {
          assert.equal(key, "drafts");
          const snapshot = copy(value);
          writes.push(snapshot);
          const position = ++saved;
          if ((change === "older-save" || change === "changed-before-write") && position === 1)
            await new Promise((resolve) => {
              releaseOlder = resolve;
            });
          else if (position === (change === "older-save" || change === "changed-before-write" ? 2 : 1))
            await new Promise((resolve) => {
              releaseStage = resolve;
            });
          else if (position === 2 && change === "failed-refresh") return false;
          else if (position === 2 && change === "refresh-proof")
            await new Promise((resolve) => {
              releaseRefresh = resolve;
            });
          disk.drafts = snapshot;
          return true;
        },
      };
      const persistence = api.createDraftPersistence({
          ...storage,
          recordIntegrity: integrity,
          captureWork() {},
          updateSaveStatus() {},
          scheduleRecoveryBackup() {},
        }),
        owner = api.createLanguageCatalog({
          ...storage,
          recordIntegrity: integrity,
          draftBundle: persistence.draftBundle,
          recoveryCaseKey: () => "a".repeat(32),
          RECOVERY_WORKSPACE: "b".repeat(32),
          recoverySnapshot: () => ({ preReplacement: true }),
          helperJSON: async (url) => (url.startsWith("/cases/resolve") ? { file: copy(fresh) } : { ok: true }),
          clearWalk() {},
          project() {},
          render() {},
          captureWork() {},
          scheduleRecoveryBackup() {},
          toast: (text) => notices.push(text),
        });
      let oldSave;
      if (change === "older-save" || change === "changed-before-write") oldSave = persistence.saveDrafts();
      let completed = false;
      const priorConfirm = global.confirm;
      global.confirm = () => true;
      const operation =
        scope === "shared"
          ? owner.openChangedShared()
          : owner.persistWorkspacePatch(
              (bundle) => {
                bundle.cases = bundle.cases.map((c) => (c.id === k.id ? { ...c, owner: "Patched owner" } : c));
                return bundle;
              },
              (bundle) => {
                s.CASES = bundle.cases;
              },
            );
      const outcome = operation
        .then(
          (value) => ({ value }),
          (error) => ({ error }),
        )
        .finally(() => {
          completed = true;
        });
      async function waitFor(predicate) {
        while (!predicate() && !completed) await tick();
        assert.ok(predicate(), "operation completed before its expected delayed boundary: " + scope + "/" + change);
      }
      try {
        if (oldSave) {
          await waitFor(() => releaseOlder && s.WORK_PATCH);
          assert.equal(writes.length, 1, "the old autosave must finish before staging");
          if (change === "changed-before-write") s.WORK.recordForms["otherdoc:note"] = { text: "Later note" };
          releaseOlder();
          await oldSave;
        }
        if (change !== "changed-before-write") {
          await waitFor(() => releaseStage);
          assert.ok(s.WORK_PATCH instanceof Promise, "new autosaves wait for the patch barrier");
        }
        if (["note", "failed-refresh", "refresh-proof", "queued-save"].includes(change)) s.WORK.recordForms["otherdoc:note"] = { text: "Later note" };
        if (change === "navigation") s.state = { screen: "library", modal: "later-note" };
        if (change === "history")
          s.EVENTS.other.push({ id: "later-event", type: "case.updated", at: "2026-11-21T12:00:00Z", payload: { text: "Confirmed later history" } });
        if (change === "case-edit") k.owner = "Later owner";
        const newer = copy(original);
        newer.case.owner = "Synthetic newer invalid proof";
        if (change === "proof") assert.equal((await integrity.verify(newer)).valid, false);
        if (change === "same-proof")
          assert.equal((await integrity.verify(copy(original), { valid: false, label: "Synthetic newer helper refusal" })).valid, false);
        let queuedSave;
        if (change === "queued-save") {
          queuedSave = persistence.saveDrafts();
          await tick();
          assert.equal(writes.length, 1, "the new autosave cannot capture staged state");
        }
        if (releaseStage) releaseStage();
        if (change === "refresh-proof") {
          await waitFor(() => releaseRefresh);
          assert.equal((await integrity.verify(newer)).valid, false);
          releaseRefresh();
        }
        const settled = await outcome;
        if (queuedSave) assert.equal(await queuedSave, true);
        const message = settled.error?.message || notices.at(-1) || "";
        assert.equal(s.WORK_PATCH, null);
        const ordinary = change === "ordinary" || change === "older-save";
        if (ordinary) {
          assert.equal(s.CASES.find((c) => c.id === k.id).owner, scope === "shared" ? "Shared owner" : "Patched owner");
          assert.deepEqual(disk.drafts.cases, s.CASES);
          if (scope === "shared") assert.equal(s.PREFLIGHT_CONFLICT, null);
          else assert.equal(settled.value, true);
        } else {
          assert.equal(
            s.CASES.find((c) => c.id === k.id).owner,
            change === "case-edit" ? "Later owner" : "Local owner",
            "stale changes are never installed",
          );
          if (change === "failed-refresh") assert.match(message, /Keep this tab open.*backup/);
          else assert.match(message, /cancelled.*newer work/);
          if (change === "navigation") assert.deepEqual(s.state, { screen: "library", modal: "later-note" });
          if (["note", "failed-refresh", "refresh-proof", "queued-save", "changed-before-write"].includes(change))
            assert.equal(s.WORK.recordForms["otherdoc:note"].text, "Later note");
          if (change === "changed-before-write") assert.equal(writes.length, 1, "no replacement write after a changed pre-write context");
          else if (change === "failed-refresh")
            assert.equal(
              disk.drafts.work.recordForms["otherdoc:note"].text,
              "Earlier note",
              "the warning does not claim a failed refresh is durable",
            );
          else {
            assert.deepEqual(disk.drafts.work, s.WORK);
            assert.deepEqual(disk.drafts.events, persistence.draftBundle().events);
            assert.deepEqual(disk.drafts.cases, s.CASES);
          }
          if (["proof", "same-proof", "refresh-proof"].includes(change)) {
            assert.equal(integrity.status(original.case).valid, false);
            assert.equal(disk.drafts.integrityRecords[0].case.owner, change === "same-proof" ? original.case.owner : newer.case.owner);
            if (change === "refresh-proof") assert.ok(writes.length >= 3, "proof changes during refresh require another acknowledgment");
          }
        }
        checked++;
      } finally {
        if (priorConfirm === undefined) delete global.confirm;
        else global.confirm = priorConfirm;
      }
    }
  }
  console.log(
    "PASS " + checked + " actual shared replacement/workspace patch continuations: later work, proof durability, failed storage and save ordering",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
