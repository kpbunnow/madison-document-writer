/* Exercise the real retained-PDF owner and Workspace labels; retained IDs remain literal JSON keys. */
const assert = require("node:assert/strict");
const { compile } = require("../fixtures/equivalence_harness.cjs");
(async () => {
  const {
    createPdfArtifacts,
    pdfTransferState,
    WriterState: state,
  } = await compile('export {createPdfArtifacts,pdfTransferState} from "./pdf_artifacts.js";');
  let passed = 0;
  for (const id of ["ordinary", "__proto__", "constructor", "toString", "hasOwnProperty", "valueOf", "toLocaleString"]) {
    for (const mode of ["verified", "offline", "cached-offline", "omitted", "refused", "null-location", "number-location"]) {
      const doc = { id, draft: false, filedAt: "2026-11-20", filedArtifact: { filename: "synthetic.pdf", sha256: "a".repeat(64) } };
      const original = JSON.stringify(doc),
        cached = mode === "cached-offline" || mode === "refused",
        signature = doc.filedArtifact.filename + "|" + doc.filedArtifact.sha256;
      Object.assign(state, {
        HELPER: mode.includes("offline") ? null : {},
        DOCS: [doc],
        ARTIFACT_SEQ: 0,
        ARTIFACT_IDENTITY: cached ? Object.fromEntries([[id, signature]]) : {},
        ARTIFACT_LOCATIONS: cached ? Object.fromEntries([[id, ["local"]]]) : {},
        ARTIFACT_VERIFY: {},
        state: { screen: "cases" },
      });
      let renders = 0;
      const expected = mode === "verified" ? "shared" : cached ? "last verified location; refresh unavailable" : "location verification unavailable";
      const owner = createPdfArtifacts({
        helperJSON: async (route, body) => {
          assert.equal(route, "/artifact/status");
          assert.deepEqual(body.items, [{ docId: id, ...doc.filedArtifact }]);
          if (mode === "refused") throw Error("Storage unavailable");
          if (mode === "omitted") return { items: [] };
          return {
            items: [
              {
                docId: id,
                sha256: doc.filedArtifact.sha256,
                locations: mode === "null-location" ? [null] : mode === "number-location" ? [1] : ["shared"],
              },
            ],
          };
        },
        render() {
          renders++;
          assert.equal(pdfTransferState(doc), expected, id + "/" + mode);
        },
      });
      await owner.refreshArtifactLocations();
      assert.equal(renders, 1);
      assert.equal(pdfTransferState(doc), expected);
      const status = mode === "verified" ? "verified" : mode.includes("offline") || mode === "refused" ? "unavailable" : "incomplete";
      assert.equal(Object.hasOwn(state.ARTIFACT_VERIFY, id), true);
      assert.equal(state.ARTIFACT_VERIFY[id], status);
      const locations = mode === "verified" ? ["shared"] : cached ? ["local"] : undefined;
      assert.equal(Object.hasOwn(state.ARTIFACT_LOCATIONS, id), locations !== undefined);
      if (locations) assert.deepEqual(JSON.parse(JSON.stringify(state.ARTIFACT_LOCATIONS))[id], locations);
      for (const map of [state.ARTIFACT_IDENTITY, state.ARTIFACT_LOCATIONS, state.ARTIFACT_VERIFY])
        assert.equal(Object.getPrototypeOf(map), Object.prototype);
      assert.equal(JSON.stringify(doc), original, "location checks never rewrite retained documents");
      passed++;
    }
  }
  for (const id of ["ordinary", "__proto__", "constructor", "toString", "hasOwnProperty", "valueOf", "toLocaleString"]) {
    const doc = { id, draft: false, filedAt: "2026-11-20", filedArtifact: { filename: "original.pdf", sha256: "a".repeat(64) } };
    Object.assign(state, {
      HELPER: {},
      DOCS: [doc],
      ARTIFACT_SEQ: 0,
      ARTIFACT_IDENTITY: {},
      ARTIFACT_LOCATIONS: {},
      ARTIFACT_VERIFY: {},
      state: { screen: "cases" },
    });
    let resolve;
    const reply = new Promise((done) => (resolve = done));
    const owner = createPdfArtifacts({
      helperJSON: () => reply,
      render: () => assert.equal(pdfTransferState(state.DOCS[0]), "location verification unavailable"),
    });
    const pending = owner.refreshArtifactLocations();
    state.DOCS = [{ ...doc, filedArtifact: { filename: "replacement.pdf", sha256: "b".repeat(64) } }];
    resolve({ items: [{ docId: id, locations: ["shared"] }] });
    await pending;
    assert.equal(Object.hasOwn(state.ARTIFACT_LOCATIONS, id), false, "a changed artifact cannot inherit an old location");
    assert.equal(Object.hasOwn(state.ARTIFACT_IDENTITY, id), false);
    assert.equal(Object.hasOwn(state.ARTIFACT_VERIFY, id), true);
    assert.equal(state.ARTIFACT_VERIFY[id], "incomplete");
    assert.equal(JSON.stringify(state.DOCS[0].filedArtifact), JSON.stringify({ filename: "replacement.pdf", sha256: "b".repeat(64) }));
    passed++;
  }
  console.log(JSON.stringify({ passed, actualPdfOwnerAndWorkspaceLabels: true }));
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
