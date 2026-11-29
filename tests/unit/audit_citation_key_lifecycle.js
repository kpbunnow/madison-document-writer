/* Real initial preparation, pricing, completion and review preserve retained charge keys. */
const assert = require("node:assert/strict"),
  { JSDOM } = require("jsdom");
(async () => {
  const dom = new JSDOM('<div id="app"></div><div id="overlay"></div>');
  Object.assign(global, { window: dom.window, document: dom.window.document });
  try {
    const flow = await require("../fixtures/citation_deposit_workflow.cjs")(),
      s = flow.WriterState,
      failures = [],
      copy = (value) => JSON.parse(JSON.stringify(value)),
      ids = ["__proto__", "constructor", "toString", "hasOwnProperty", "valueOf", "toLocaleString", "ordinary"],
      roots = [...new Set([Object.prototype, ...ids.map((id) => ({})[id]).filter((value) => value && typeof value === "function")])];
    let checks = 0;
    for (const id of ids) {
      for (const mode of ["scheduled restoration", "measurements", "approved basis", "missing request"]) {
        const globalsBefore = roots.map((root) => Object.getOwnPropertyDescriptors(root));
        try {
          s.DOCS = [];
          s.REINSP = [];
          s.EVENTS = {};
          s.state.docId = null;
          flow.newDoc("k1", "notice");
          const d = flow.doc(s.state.docId),
            ord = mode === "measurements" ? "10.101(7)(b)" : mode === "scheduled restoration" ? "27.05(2)(b)" : "SPS321.125";
          d.items = [
            {
              id,
              no: "1",
              title: "Synthetic violation",
              text: "Synthetic corrective action.",
              cite: true,
              sections: [ord],
              due: flow.addDays(d.mailed, 21),
            },
          ];
          d.cits = {};
          d.depositRequests = {};
          if (mode === "missing request") {
            const before = copy(d);
            assert.equal(
              flow.depositStep.complete(d, id, {
                ord,
                depositMode: "base",
                base: "5000",
                depositSource: "Synthetic court approved base.",
                differentChargeSource: "Synthetic retained source",
              }),
              false,
              "an inherited property is not a real completion request",
            );
            assert.deepEqual(copy(d), before);
          } else {
            flow.initialCitations.prepare(d);
            if (mode === "scheduled restoration") {
              assert.equal(Object.hasOwn(d.cits, id), true);
              assert.equal(d.cits[id].amount, "197.00");
              const retained = copy(d.cits[id]);
              delete d.cits[id];
              d.depositRequests = { [id]: retained };
              flow.initialCitations.prepare(d);
              assert.equal(Object.hasOwn(d.cits, id), true, "priced request promotion must retain its own key");
              assert.equal(d.cits[id].num, retained.num);
              assert.equal(d.cits[id].amount, retained.amount);
            } else {
              assert.equal(Object.hasOwn(d.depositRequests, id), true, "unpriced charge remains a real recoverable request");
              assert.equal(Object.hasOwn(d.cits, id), false);
              const number = d.depositRequests[id].num;
              if (mode === "measurements") {
                assert.ok(d.depositRequests[id].measurementFields.length);
                assert.equal(
                  flow.depositStep.complete(d, id, {
                    depositMode: "schedule",
                    measurements: { diameter: 12 },
                    differentChargeSource: "Synthetic retained source",
                  }),
                  true,
                );
                assert.equal(d.cits[id].amount, "2347.00");
              } else {
                assert.equal(
                  flow.depositStep.complete(d, id, {
                    ord,
                    depositMode: "base",
                    base: "5000",
                    depositSource: "Synthetic court approved base.",
                    differentChargeSource: "Synthetic retained source",
                  }),
                  true,
                );
                assert.equal(d.cits[id].amount, "6411.00");
              }
              assert.equal(Object.hasOwn(d.cits, id), true, "completed charge must serialize");
              assert.equal(d.cits[id].num, number);
            }
            assert.equal(Object.hasOwn(d.depositRequests, id), false);
            assert.deepEqual(copy(d).cits[id], d.cits[id], "completed pricing survives JSON saving");
            const review = JSDOM.fragment(flow.citationReview(d)),
              card = review.querySelector("[data-charge]");
            assert.ok(card, "completed charge remains available for review");
            assert.equal(card.hasAttribute("data-deposit-request"), false, "missing request is not inherited");
            assert.equal(card.querySelector("[data-deposit-form]"), null, "review cannot manufacture an incomplete request");
            assert.equal(flow.citationDepositFault(d.cits[id], flow.initialCitations.preview(d), d.items[0]), "");
            assert.equal(Object.getPrototypeOf(d.cits), Object.prototype);
            assert.equal(Object.getPrototypeOf(d.depositRequests), Object.prototype);
          }
        } catch (error) {
          failures.push(id + "/" + mode + ": " + error.message);
        } finally {
          roots.forEach((root, n) => {
            try {
              assert.deepEqual(
                Object.getOwnPropertyDescriptors(root),
                globalsBefore[n],
                "pricing cannot modify global prototypes or inherited functions",
              );
            } catch (error) {
              failures.push(id + "/" + mode + ": " + error.message);
            }
            for (const key of Reflect.ownKeys(root)) if (!Object.hasOwn(globalsBefore[n], key)) delete root[key];
            Object.defineProperties(root, globalsBefore[n]);
          });
        }
        checks++;
      }
    }
    if (failures.length) console.error(failures.join("\n"));
    assert.deepEqual(failures, [], "retained charge/request keys must survive every real pricing transition");
    console.log(
      "PASS " +
        checks +
        " real citation key lifecycles: scheduled promotion, measurements, approved basis, missing-request refusal and completed review",
    );
  } finally {
    dom.window.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
