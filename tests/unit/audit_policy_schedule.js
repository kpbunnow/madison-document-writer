/* The typed schedule-rule shapes cover the generated policy exactly (2026-11-30, synthetic checks over real policy data):
   every rule in every entry, fallback row and dated version matches the one shape its kind names and no other, so
   pricing never reads a current rule through a shape that does not hold. A row missing a field its kind needs matches
   none. */
const assert = require("node:assert/strict"),
  path = require("node:path"),
  esbuild = require("esbuild");

(async () => {
  const dir = path.resolve(__dirname, "../../app/modules");
  const built = await esbuild.build({
    stdin: { contents: 'export {RULE_SHAPES} from "./policy_schedule.js"; export {CITATION_POLICY} from "./citation_policy.js";', resolveDir: dir },
    bundle: true,
    write: false,
    format: "cjs",
    plugins: [
      {
        name: "data",
        setup(b) {
          b.onResolve({ filter: /\/data\// }, (a) => ({
            path: path.resolve(__dirname, "../../build/generated/modules/data", path.basename(a.path)),
          }));
        },
      },
    ],
  });
  const box = { exports: {} };
  new Function("module", "exports", built.outputFiles[0].text)(box, box.exports);
  const { RULE_SHAPES, CITATION_POLICY: P } = box.exports;
  const rules = [];
  for (const row of [...P.entries, ...(P.fallback || [])]) {
    if (row.rule) rules.push(row.rule);
    for (const version of row.versions || []) if (version.rule) rules.push(version.rule);
  }
  assert.ok(rules.length > 20, "the policy carries priced rules");
  const kinds = new Set();
  for (const rule of rules) {
    const matched = Object.entries(RULE_SHAPES)
      .filter(([, guard]) => guard(rule))
      .map(([kind]) => kind);
    assert.deepEqual(matched, [rule.kind], "rule " + JSON.stringify(rule) + " matches exactly its own shape");
    kinds.add(rule.kind);
  }
  // The fields pricing reads for each kind; other fields (such as lastOpenEnded) are informational.
  const REQUIRED = {
    tiers: ["amountsCents"],
    "per-inch": ["perInchCents"],
    "tree-alternative": ["perInchCents", "offenseCents"],
    "tree-increment": ["initialCents", "threshold", "firstInchCents", "laterInchCents"],
    "building-duration": ["areaThreshold", "daysThreshold", "largeCents", "smallCents"],
    bands: ["field", "bands"],
    mandatory: [],
  };
  for (const rule of rules) {
    for (const key of REQUIRED[rule.kind]) {
      const broken = { ...rule };
      delete broken[key];
      assert.equal(RULE_SHAPES[rule.kind](broken), false, rule.kind + " without " + key + " matches no shape");
    }
  }
  console.log("PASS policy schedule shapes: " + rules.length + " rules across " + kinds.size + " kinds each match exactly their shape");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
