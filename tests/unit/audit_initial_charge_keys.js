/* Initial citation preparation keeps retained item IDs as literal charge/request keys. */
const assert = require("node:assert/strict"),
  { compile } = require("../fixtures/equivalence_harness.cjs");
(async () => {
  const api = await compile('export {initInitialCitations} from "./initial_citations.js";'),
    copy = (value) => JSON.parse(JSON.stringify(value));
  let checks = 0;
  const failures = [];
  for (const id of ["__proto__", "constructor", "toString", "hasOwnProperty", "valueOf", "toLocaleString", "ordinary"]) {
    for (const mode of ["fresh", "empty maps", "existing charge", "pending request", "other request", "pending save", "issued"]) {
      const draft = {
          id: "draft",
          caseId: "case",
          type: "notice",
          draft: true,
          mailed: "2026-11-20",
          items: [{ id, no: "1", sections: ["27.05(2)(s)"], title: "Synthetic violation", cite: true }],
        },
        existing = { num: "B-RETAINED", ord: "27.05(2)(s)", preparedSections: ["27.05(2)(s)"], amount: "123.45", depositSource: "Retained source" },
        request = { num: "B-REQUEST", reason: "Approved basis still required", measurements: { retained: true } },
        calls = [];
      if (mode !== "fresh") {
        draft.cits = {};
        draft.depositRequests = {};
      }
      if (mode === "existing charge") draft.cits = { [id]: existing };
      if (mode === "pending request") draft.depositRequests = { [id]: request };
      if (mode === "other request") draft.depositRequests = { "other-item": request };
      if (mode === "pending save") draft.pendingAmendment = { id: "retained-attempt" };
      if (mode === "issued") delete draft.draft;
      const before = copy(draft);
      Object.assign(api.WriterState, {
        CASES: [{ id: "case", number: "QA-INITIAL-KEY", inspectorId: "i4", date: "2026-11-20" }],
        DOCS: [draft],
        EVENTS: { case: [] },
      });
      const owner = api.initInitialCitations({
        libraryReview: {
          refresh() {
            calls.push("catalog");
          },
        },
        citationPricing: {
          refresh() {
            calls.push("pricing");
          },
        },
        uid: () => "initial-citation",
        citationNumber: () => "B-NEW",
        inspAt: () => ({ date: "2026-11-20", time: "12:00" }),
        nextCourtDate: () => "2026-12-20",
        citationTier: () => "1st",
        fmtDate: String,
        applyDeposit(d, itemId, ord) {
          assert.equal(d, draft);
          assert.equal(itemId, id);
          assert.equal(ord, "27.05(2)(s)");
          calls.push("apply");
        },
      });
      try {
        owner.prepare(draft);
        if (["pending save", "issued"].includes(mode)) {
          assert.deepEqual(draft, before);
          assert.deepEqual(calls, []);
        } else if (mode === "pending request") {
          assert.equal(Object.hasOwn(draft.cits, id), false);
          assert.equal(draft.depositRequests[id], request);
          assert.deepEqual(copy(draft).depositRequests[id], before.depositRequests[id]);
          assert.equal(calls.includes("apply"), false);
        } else if (mode === "existing charge") {
          assert.equal(draft.cits[id], existing);
          assert.deepEqual(copy(draft).cits[id], before.cits[id]);
          assert.equal(calls.includes("apply"), false);
        } else {
          assert.equal(Object.hasOwn(draft.cits, id), true, "selected charge is real own data");
          assert.equal(copy(draft).cits[id].num, "B-NEW");
          assert.equal(draft.cits[id].ord, "27.05(2)(s)");
          assert.equal(draft.cits[id].issued, before.mailed);
          assert.equal(calls.filter((x) => x === "apply").length, 1);
          const charge = draft.cits[id];
          owner.prepare(draft);
          assert.equal(draft.cits[id], charge, "repeat preparation retains its original charge");
          assert.equal(calls.filter((x) => x === "apply").length, 1, "repeat preparation does not recreate the charge");
          if (mode === "other request") assert.equal(draft.depositRequests["other-item"], request);
        }
        if (draft.cits) assert.equal(Object.getPrototypeOf(draft.cits), Object.prototype);
        if (draft.depositRequests) assert.equal(Object.getPrototypeOf(draft.depositRequests), Object.prototype);
        assert.deepEqual(draft.items, before.items, "item/source identities and original facts stay unchanged");
      } catch (error) {
        failures.push(id + "/" + mode + ": " + error.message);
      }
      checks++;
    }
  }
  if (failures.length) console.error(failures.join("\n"));
  assert.deepEqual(failures, [], "all supported retained initial item keys must be prepared or retained deliberately");
  console.log(
    "PASS " +
      checks +
      " actual initial-charge key cases: new/repeated preparation, retained prices/requests, unrelated work and pending/issued guards",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
