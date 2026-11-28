/* Folder enumeration keeps the originating view and only the latest request may open its dialog. */
const assert = require("node:assert/strict"),
  { compile } = require("../fixtures/equivalence_harness.cjs");
globalThis.__TEST_BUILD__ = false;
(async () => {
  const { createWorkspaceEvents, WriterState: s } = await compile('export {createWorkspaceEvents} from "./workspace_events.js";');
  const originalDocument = globalThis.document,
    tick = () => new Promise(setImmediate);
  let checked = 0;
  try {
    for (const route of ["btn-browse", "btn-openfile", "data-openfile"]) {
      for (const change of ["none", "navigation", "modal", "document", "worksheet", "newer", "same-screen", "utility", "error", "stale-error"]) {
        Object.assign(s, {
          CASES: [],
          DOCS: [],
          WORK: { recordForms: { "other:recordnote": { text: "retained unsent note" } } },
          state: { screen: "cases", modal: null, docId: "one", reinspId: null },
        });
        const root = { firstElementChild: {} },
          utility = { firstElementChild: {} },
          requests = [],
          notices = [];
        globalThis.document = { querySelector: (selector) => (selector === "#app" ? root : utility) };
        let click,
          renders = 0;
        createWorkspaceEvents({
          ui: {
            captureWork() {},
            render() {
              renders++;
            },
            toast: (message) => notices.push(message),
          },
          cases: { storageMode: () => "folder", listCaseFolder: () => new Promise((resolve, reject) => requests.push({ resolve, reject })) },
        }).registerWorkspaceClicks({
          addEventListener: (_, listener) => {
            click = listener;
          },
        });
        const button = { id: route === "data-openfile" ? "" : route, dataset: {}, hasAttribute: (name) => route === name };
        button.closest = () => button;
        await click({ target: button });
        assert.equal(requests.length, 1);
        if (change === "navigation") s.state.screen = "tools";
        if (["modal", "stale-error"].includes(change)) s.state.modal = "recordnote";
        if (change === "document") s.state.docId = "other";
        if (change === "worksheet") s.state.reinspId = "later_visit";
        if (change === "same-screen") root.firstElementChild = {};
        if (change === "utility") utility.firstElementChild = {};
        if (change === "newer") {
          await click({ target: button });
          requests[1].resolve([{ name: "new.json" }]);
          await tick();
          assert.equal(s.state.folder[0].name, "new.json");
        }
        if (change.includes("error")) requests[0].reject(Error("Synthetic listing failure"));
        else requests[0].resolve([{ name: "old.json" }]);
        await tick();
        assert.equal(s.WORK.recordForms["other:recordnote"].text, "retained unsent note");
        if (change === "none") {
          assert.equal(s.state.modal, "folder");
          assert.equal(s.state.folder[0].name, "old.json");
          assert.equal(renders, 1);
        } else if (change === "newer") {
          assert.equal(s.state.folder[0].name, "new.json");
          assert.equal(renders, 1);
        } else {
          assert.equal(s.state.folder, undefined, change + ": late results cannot install a folder dialog");
          assert.equal(renders, 0);
          if (change === "error") {
            assert.equal(notices.length, 1);
            assert.match(notices[0], /Could not read.*Synthetic listing failure/);
          } else assert.deepEqual(notices, [], "stale failures do not interrupt later work");
          if (["modal", "stale-error"].includes(change)) assert.equal(s.state.modal, "recordnote");
        }
        checked++;
      }
    }
    let click,
      picked = 0;
    Object.assign(s, { CASES: [], DOCS: [], state: { screen: "cases", modal: null } });
    createWorkspaceEvents({
      ui: { captureWork() {} },
      cases: {
        storageMode: () => "device",
        pickCaseFile: () => {
          picked++;
        },
      },
    }).registerWorkspaceClicks({
      addEventListener: (_, listener) => {
        click = listener;
      },
    });
    const button = { id: "btn-openfile", dataset: {}, hasAttribute: () => false };
    button.closest = () => button;
    await click({ target: button });
    assert.equal(picked, 1, "the native picker stays synchronous in the original action");
    checked++;
    console.log("PASS " + checked + " actual workspace folder continuations and synchronous native picker");
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
