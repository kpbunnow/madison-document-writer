/* A compiler that fails to start or is interrupted must never make the checked-JavaScript CLI pass. */
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  { spawnSync } = require("node:child_process");
const ROOT = process.env.DW_REPO_ROOT || path.resolve(__dirname, "../.."),
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "dw-compiler-exit-"));
const cases = [
  { name: "success", result: { status: 0, stdout: "checked\n", stderr: "" }, exit: 0 },
  { name: "type errors", result: { status: 2, stdout: "type error\n", stderr: "compiler detail\n" }, exit: 2 },
  { name: "interruption", result: { status: null, signal: "SIGTERM", stdout: "", stderr: "" }, exit: 1, diagnostic: "SIGTERM" },
  {
    name: "spawn failure",
    result: { status: null, error: { message: "compiler could not start" }, stdout: "", stderr: "" },
    exit: 1,
    diagnostic: "compiler could not start",
  },
  { name: "missing exit status", result: { status: null, stdout: "", stderr: "" }, exit: 1, diagnostic: "TypeScript" },
];
try {
  for (const scenario of cases) {
    const preload = path.join(dir, "preload.cjs"),
      proof = path.join(dir, "config.json");
    fs.writeFileSync(
      preload,
      `const fs = require("node:fs");
require("node:child_process").spawnSync = (executable, args) => {
  const config = args[args.indexOf("-p") + 1];
  const value = JSON.parse(fs.readFileSync(config, "utf8"));
  fs.writeFileSync(${JSON.stringify(proof)}, JSON.stringify({config, files:value.files}));
  return ${JSON.stringify(scenario.result)};
};\n`,
    );
    const run = spawnSync(process.execPath, ["--require", preload, "tools/checked_tsc.cjs", "app/modules/calendar.js"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    assert.ifError(run.error);
    assert.equal(run.status, scenario.exit, scenario.name + " reports its compiler outcome");
    assert.equal(run.stdout, scenario.result.stdout, scenario.name + " retains compiler stdout");
    assert.ok(run.stderr.startsWith(scenario.result.stderr), scenario.name + " retains compiler stderr");
    if (scenario.diagnostic) assert.ok(run.stderr.includes(scenario.diagnostic), scenario.name + " explains why checking failed");
    const config = JSON.parse(fs.readFileSync(proof, "utf8"));
    assert.deepEqual(config.files, [path.join(ROOT, "app/modules/calendar.js")]);
    assert.equal(fs.existsSync(config.config), false, scenario.name + " removes its temporary compiler configuration");
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log("PASS checked TypeScript CLI: successful, rejected, interrupted, unavailable and incomplete compiler outcomes");
