/* The real chooser reports the families it actually lists, including restricted/referred cases. */
const assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");
const { compile } = require("../fixtures/equivalence_harness.cjs");
(async () => {
  const { initNewDocuments, WriterState: state } = await compile('export {initNewDocuments} from "./new_documents.js";');
  let passed = 0;
  for (const referred of [false, true]) {
    for (const corrected of [false, true]) {
      const source = {
        id: "notice",
        caseId: "case",
        type: "notice",
        draft: false,
        items: [{ id: "item", no: "1", text: "Synthetic", sections: ["27.05(2)(c)"], due: "2026-12-20" }],
      };
      const visit = {
        id: "visit",
        caseId: "case",
        sourceDocId: "notice",
        draft: true,
        date: "2026-11-20",
        time: "10:00",
        results: { item: { oc: corrected ? "corrected" : "none" } },
        followupIntent: "",
      };
      Object.assign(state, {
        CASES: [{ id: "case", number: "QA-COUNT" }],
        DOCS: [source, ...(referred ? [{ ...source, id: "referral", type: "referral" }] : [])],
        REINSP: [visit],
        EVENTS: { case: [] },
        WORK: {},
        state: {},
      });
      const documents = JSON.stringify(state.DOCS);
      const owner = initNewDocuments({ worksheetFaults: () => [], fmtDate: String, today: new Date("2026-11-29T12:00:00Z") });
      const dom = new JSDOM(owner.chooser(visit));
      try {
        const expected = referred ? 3 : 11;
        const detail = [...dom.window.document.querySelectorAll("details")].find((node) =>
          node.querySelector("summary")?.textContent.startsWith("All document types"),
        );
        assert.equal(detail.querySelector("summary").textContent, "All document types (" + expected + " families) / why unavailable");
        assert.equal(detail.querySelectorAll("ul > li").length, expected);
        if (!referred) assert.match(detail.textContent, /Reinspection Notice/);
        else assert.match(detail.textContent, /Update for Case Referral/);
        assert.equal(JSON.stringify(state.DOCS), documents, "counting never changes issued history");
        assert.equal(dom.window.document.querySelectorAll("[data-create-action]").length, 1);
        passed++;
      } finally {
        dom.window.close();
      }
    }
  }
  console.log(JSON.stringify({ passed, actualChooserFamilies: true }));
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
