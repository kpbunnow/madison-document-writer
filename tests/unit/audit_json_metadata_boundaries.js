/* JSON metadata must remain own data through loading, migration, merge, acknowledgments and replay. */
const assert = require("node:assert/strict"),
  { compile } = require("../fixtures/equivalence_harness.cjs");
globalThis.__TEST_BUILD__ = false;
(async () => {
  const api = await compile(
    'export {createCaseLoading} from "./case_loading.js";export {caseFile} from "./case_records.js";export {migrate} from "./case_migrations.js";export {mergeCaseDetails} from "./case_file_rules.js";export {mergeSavedCase,applyCommittedCase} from "./case_store_port.js";export {createLanguageCatalog} from "./language_catalog.js";export {replayEvents} from "./case_projection.js";export {copiesOwner} from "./mailing_rules.js";export {stableJSON} from "./record_values.js";',
  );
  const copy = (value) => JSON.parse(JSON.stringify(value)),
    metadata = (target, value) => Object.defineProperty(target, "__proto__", { value, enumerable: true, configurable: true, writable: true }),
    base = { id: "case", number: "QA-METADATA", address: "1 TEST ST", owner: "SYNTHETIC OWNER", date: "2026-11-28", inspectorId: "i4" },
    file = () => ({ format: "madison-case-file", schema: 4, case: copy(base), inspectors: [], events: [] });
  let checked = 0;
  for (const value of [{ copyOwner: false }, {}, null, "retained metadata", ["retained metadata"], false]) {
    Object.assign(api.WriterState, {
      CASES: [],
      DOCS: [],
      REINSP: [],
      EVENTS: {},
      SAVE_CHECKPOINTS: {},
      WORK: { entry: {}, recordForms: {} },
      seq: 0,
      state: { screen: "cases", modal: null },
    });
    const owner = api.createCaseLoading({ toast() {}, render() {}, saveDrafts() {}, refreshArtifactLocations() {} });
    const first = owner.loadCaseFile(JSON.stringify(file()));
    assert.ok(first);
    const incoming = file();
    metadata(incoming.case, value);
    const loaded = owner.loadCaseFile(JSON.stringify(incoming));
    assert.equal(loaded, first, "the live case identity stays stable");
    assert.equal(Object.getPrototypeOf(loaded), Object.prototype, "incoming JSON cannot replace a case prototype");
    assert.equal(api.copiesOwner(loaded), true, "inert metadata cannot suppress the owner's carbon copy");
    assert.equal(Object.hasOwn(loaded, "__proto__"), true);
    assert.deepEqual(loaded.__proto__, value);
    assert.deepEqual(api.caseFile(loaded.id).case.__proto__, value, "metadata survives export as data");
    assert.equal(owner.loadCaseFile(JSON.stringify(incoming)), loaded, "repeated opening keeps the same case");
    const removed = owner.loadCaseFile(JSON.stringify(file()));
    assert.equal(removed, loaded);
    assert.equal(Object.hasOwn(removed, "__proto__"), false, "a remote metadata deletion stays a deletion");
    assert.equal(Object.getPrototypeOf(removed), Object.prototype);
    checked++;
  }
  const local = metadata(copy(base), {}),
    remote = copy(base);
  const merged = api.mergeCaseDetails(local, remote, copy(base));
  assert.equal(Object.hasOwn(merged, "__proto__"), true, "an empty local metadata object differs from an absent field");
  assert.deepEqual(merged.__proto__, {});
  assert.equal(Object.getPrototypeOf(merged), Object.prototype);
  const catalog = api.createLanguageCatalog({ recordIntegrity: { status: () => ({ valid: true }) } });
  const comparison = catalog.compareSharedCase(local, [], file(), { case: copy(base), events: [] }, false);
  assert.equal(comparison.kind, "local-only");
  assert.deepEqual(
    comparison.fields.find((field) => field.field === "__proto__"),
    {
      field: "__proto__",
      local: {},
      shared: undefined,
      localChanged: true,
      sharedChanged: false,
    },
  );
  assert.equal(Object.hasOwn(comparison.merged, "__proto__"), true);
  checked++;
  for (const kind of ["mine", "shared", "merge"]) {
    const changedLocal = metadata(copy(base), { copyOwner: false }),
      baseline = metadata(copy(base), { baseline: true }),
      conflict = catalog.compareSharedCase(changedLocal, [], file(), { case: baseline, events: [] }, false),
      choices = { ["__proto__"]: { kind, value: { merged: true } } };
    assert.equal(conflict.kind, "conflict");
    const resolved = catalog.resolvedCaseFields(changedLocal, remote, conflict, choices);
    assert.equal(Object.getPrototypeOf(resolved), Object.prototype, "manual field choices cannot replace a case prototype");
    assert.equal(api.copiesOwner(resolved), true);
    if (kind === "shared") assert.equal(Object.hasOwn(resolved, "__proto__"), false);
    else {
      assert.equal(Object.hasOwn(resolved, "__proto__"), true);
      assert.deepEqual(resolved.__proto__, kind === "mine" ? { copyOwner: false } : { merged: true });
    }
    checked++;
  }
  for (const schema of [2, 3]) {
    const incoming = metadata({ ...file(), schema }, { exportedBy: "Synthetic injected actor" });
    const migrated = api.migrate(copy(incoming));
    assert.equal(migrated.schema, 4);
    assert.equal(Object.getPrototypeOf(migrated), Object.prototype);
    assert.equal(migrated.exportedBy, undefined);
    assert.equal(Object.hasOwn(migrated, "__proto__"), true);
    assert.deepEqual(migrated.__proto__, incoming.__proto__);
    checked++;
  }
  for (const consumer of ["mergeSavedCase", "applyCommittedCase"]) {
    for (const change of ["add", "delete", "later-local"]) {
      const submitted = file(),
        result = { name: "case.json", revision: "saved", file: file() };
      if (change === "delete") metadata(submitted.case, { before: true });
      else metadata(result.file.case, { copyOwner: false });
      const current = copy(submitted.case);
      if (change === "later-local") metadata(current, { later: true });
      let mergedEvents = 0,
        projects = 0;
      const services = {
        mergeCaseEvents: () => {
          mergedEvents++;
        },
        project: () => {
          projects++;
        },
      };
      if (consumer === "mergeSavedCase") api.mergeSavedCase(services, current, current.id, copy(submitted.case), result);
      else api.applyCommittedCase(services, [current], submitted, result);
      assert.equal(Object.getPrototypeOf(current), Object.prototype);
      assert.equal(api.copiesOwner(current), true);
      assert.equal(mergedEvents, 1);
      assert.equal(projects, consumer === "applyCommittedCase" ? 1 : 0);
      if (change === "delete") assert.equal(Object.hasOwn(current, "__proto__"), false);
      else assert.deepEqual(current.__proto__, change === "later-local" ? { later: true } : { copyOwner: false });
      checked++;
    }
  }
  const withMetadata = { case: metadata(copy(base), { copyOwner: false }) };
  assert.notEqual(api.stableJSON(withMetadata), api.stableJSON({ case: copy(base) }), "change detection cannot discard a JSON key");
  assert.deepEqual(JSON.parse(api.stableJSON(withMetadata)), withMetadata);
  checked++;
  const results = metadata({}, { oc: "progress", on: "2026-11-28" }),
    revision = metadata({}, { reason: "inert metadata" });
  const replayed = api.replayEvents([
    { id: "original", type: "notice.issued", at: "2026-11-27T12:00:00Z", payload: { snapshot: { id: "notice", type: "notice", items: [] } } },
    { id: "visit", type: "reinspection.recorded", at: "2026-11-28T12:00:00Z", payload: { reinspection: { id: "r", results: {} } } },
    {
      id: "revision",
      type: "correction.issued",
      at: "2026-11-28T13:00:00Z",
      by: "inspector",
      payload: {
        replaces: "notice",
        snapshot: { id: "corrected", type: "notice", items: [], revision },
        visitCorrection: { id: "r", date: "2026-11-28", time: "12:00", results },
      },
    },
  ]);
  const visit = replayed.reinspections[0],
    corrected = replayed.documents.find((doc) => doc.id === "corrected");
  assert.equal(Object.getPrototypeOf(visit.results), Object.prototype);
  assert.equal(Object.hasOwn(visit.results, "__proto__"), true);
  assert.deepEqual(visit.results.__proto__, results.__proto__);
  assert.equal(Object.getPrototypeOf(corrected.revision), Object.prototype);
  assert.equal(corrected.revision.reason, undefined);
  assert.deepEqual(corrected.revision.__proto__, revision.__proto__);
  checked++;
  assert.equal({}.copyOwner, undefined, "this correction does not change global prototypes");
  console.log(
    "PASS " +
      checked +
      " actual JSON metadata boundary cases: loading/copies, local edits, comparison, migration, acknowledgments, change detection and replay",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
