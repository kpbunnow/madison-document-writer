/* The correction carry-forward rule has one owner (correction_comparison.js) and every consumer applies it (item 2 of
   the December 5 backlog). A correction may keep an item's issued due date, or a charge's issued court date, even once
   it is past; any other past date is flagged. Readiness (Documents and history), citation due-date spacing (Case work)
   and due-date input (Event owners) take the rule from its owner rather than from the startup root. The change exercise
   rebuilds the same consumers with a one-site change to the rule and checks that every one of them follows it. */
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  esbuild = require("esbuild");
const { moduleGraph } = require("../../tools/module_graph.cjs");
const root = path.resolve(__dirname, "../.."),
  dir = path.join(root, "app/modules"),
  OWNER = path.join(dir, "correction_comparison.js");

async function load(replacement) {
  const built = await esbuild.build({
    stdin: {
      contents: `export * from './correction_comparison.js';
        export { readinessPast, readinessCitBad } from './document_readiness_rules.js';
        export { dueDateChecks } from './citation_workflow_checks.js';
        export { editItemDue } from './editor_events_input.js';
        export { WriterState } from './state.js';`,
      resolveDir: dir,
    },
    bundle: true,
    format: "cjs",
    write: false,
    plugins: [
      {
        name: "data",
        setup(b) {
          b.onResolve({ filter: /\/data\// }, (a) => ({ path: path.join(root, "build/generated/modules/data", path.basename(a.path)) }));
          if (replacement)
            b.onLoad({ filter: /correction_comparison\.js$/ }, () => ({ contents: replacement(fs.readFileSync(OWNER, "utf8")), loader: "js" }));
        },
      },
    ],
  });
  const box = { exports: {} };
  new Function("module", "exports", built.outputFiles[0].text)(box, box.exports);
  return box.exports;
}

const TODAY = "2026-10-26";
const source = () => ({
  id: "src",
  caseId: "c",
  type: "citation",
  items: [
    { id: "a", no: "1", due: "2026-10-01" },
    { id: "b", no: "2", due: "2026-10-05" },
  ],
  cits: { a: { courtDate: "2026-10-02" }, b: { courtDate: "2026-10-03" } },
});
const correction = (changes = {}) => {
  const d = { ...source(), id: "fix", draft: true, correction: { targetId: "src" } };
  d.items = d.items.map((i) => ({ ...i, ...(changes[i.id] || {}) }));
  d.cits = Object.fromEntries(Object.entries(d.cits).map(([id, c]) => [id, { ...c, ...((changes[id] || {}).cit || {}) }]));
  return d;
};

// What each consumer decides about a correction, through the rule the bundle was built with.
function decisions(m, d) {
  const services = { unchangedCorrectionValue: m.unchangedCorrectionValue, unchangedCourtDate: m.unchangedCourtDate, today: TODAY };
  const spacing = [];
  m.dueDateChecks(services, d, spacing, () => {});
  const toasts = [];
  m.editItemDue(
    {
      actions: { MINDUE: () => "2026-10-27", updateDueIndicators() {}, unchangedCorrectionValue: m.unchangedCorrectionValue },
      ui: { toast: (text) => toasts.push(text), syncChip() {} },
    },
    d,
    d.items[0],
    d.items[0].due,
  );
  return {
    pastDue: m.readinessPast({ noDates: false, keepsDates: false, live: d.items, services, d }),
    pastCourt: m.readinessCitBad({ d, cited: d.items, services }),
    spacingOk: spacing.find((c) => /seven days/.test(c.t)).ok,
    inputWarned: toasts.length > 0,
  };
}

(async () => {
  const graph = moduleGraph(dir);
  // One owner: no other module defines the rule, and each consuming area imports it from the owner.
  for (const name of Object.keys(graph.imports))
    if (name !== "correction_comparison.js")
      assert.doesNotMatch(
        fs.readFileSync(path.join(dir, name), "utf8"),
        /(const|function|let)\s+unchanged(CorrectionValue|CourtDate)\b\s*=?/,
        name + " must not define its own correction comparison",
      );
  for (const area of ["documents_area.js", "casework_area.js", "events_area.js"])
    assert.ok(graph.imports[area].includes("./correction_comparison.js"), area + " takes the rule from its owner");
  assert.deepEqual(graph.imports["correction_comparison.js"].sort(), ["./record_values.js", "./writer_queries.js"]);
  assert.doesNotMatch(
    fs.readFileSync(path.join(dir, "app_core.js"), "utf8"),
    /unchanged(CorrectionValue|CourtDate): \(\) =>/,
    "not wired through the root",
  );

  const m = await load();
  const s = m.WriterState;
  s.CASES = [{ id: "c" }];
  s.DOCS = [source()];
  s.REINSP = [];
  s.EVENTS = {};

  // The rule: equal issued values are unchanged; anything else, or no source, is not.
  const kept = correction();
  assert.equal(m.unchangedCorrectionValue(kept, "a", "due"), true);
  assert.equal(m.unchangedCourtDate(kept, "a"), true);
  const moved = correction({ a: { due: "2026-10-02", cit: { courtDate: "2026-10-04" } } });
  assert.equal(m.unchangedCorrectionValue(moved, "a", "due"), false);
  assert.equal(m.unchangedCourtDate(moved, "a"), false);
  assert.equal(m.unchangedCorrectionValue(moved, "b", "due"), true, "other items are compared on their own");
  assert.equal(m.unchangedCorrectionValue({ ...kept, correction: undefined }, "a", "due"), false, "only a correction retains");
  assert.equal(m.unchangedCorrectionValue(kept, "missing", "due"), false);
  assert.equal(m.unchangedCourtDate(kept, "missing"), false);
  assert.equal(m.unchangedCorrectionValue({ ...kept, items: [{ id: "a", due: ["2026-10-01"] }] }, "a", "due"), false, "values compare by value");

  // Live lookup: a restored workspace replaces the arrays; the rule reads the source as it now is.
  s.DOCS = [{ ...source(), items: [{ id: "a", no: "1", due: "2026-09-01" }, source().items[1]] }];
  assert.equal(m.unchangedCorrectionValue(kept, "a", "due"), false, "the restored source is read, not a captured one");
  s.DOCS = [];
  assert.equal(m.unchangedCorrectionValue(kept, "a", "due"), false, "no source document, nothing retained");
  s.DOCS = [source()];

  // Every consumer accepts retained past dates and flags changed ones.
  assert.deepEqual(decisions(m, kept), { pastDue: 0, pastCourt: 0, spacingOk: true, inputWarned: false });
  const changed = correction({
    a: { due: "2026-10-02", cit: { courtDate: "2026-10-04" } },
    b: { due: "2026-10-06", cit: { courtDate: "2026-10-07" } },
  });
  assert.deepEqual(decisions(m, changed), { pastDue: 2, pastCourt: 2, spacingOk: false, inputWarned: true });

  // Change exercise: one edit in the owner (a correction no longer retains anything) reaches all four decisions in all
  // three areas, with no consumer edited.
  const neverRetained = await load((text) => {
    const changedText = text
      .replace(
        "return !!old && !!it && stableJSON(old[key]) === stableJSON(it[key]);",
        "return false && !!old && !!it && stableJSON(old[key]) === stableJSON(it[key]);",
      )
      .replace("return !!src && !!src.cits", "return false && !!src && !!src.cits");
    assert.notEqual(changedText, text, "the exercise edits the owner");
    return changedText;
  });
  Object.assign(neverRetained.WriterState, { CASES: [{ id: "c" }], DOCS: [source()], REINSP: [], EVENTS: {} });
  assert.deepEqual(decisions(neverRetained, correction()), { pastDue: 2, pastCourt: 2, spacingOk: false, inputWarned: true });
  console.log("PASS correction comparison: one owner, live source lookup, four consumer decisions follow a one-site rule change");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
