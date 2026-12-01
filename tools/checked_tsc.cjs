/* Strict tsc --checkJs over the given files with tools/tsconfig.checked.json. rootDirs lets the checked modules resolve
   ./data/*.js imports to the policy data the build generates under build/generated/modules, so their types come from
   the real generated values. tsc cannot take a project and a file list together, so a throwaway config extending the
   checked one is written under build/typecheck and removed afterwards. */
const fs = require("fs"),
  path = require("path"),
  { spawnSync } = require("child_process");
const ROOT = path.resolve(__dirname, "..");

function checkedTsc(files, extra = [], cwd = ROOT) {
  const dir = path.join(ROOT, "build", "typecheck");
  fs.mkdirSync(dir, { recursive: true });
  const config = path.join(dir, "checked-" + process.pid + "-" + Date.now() + "-" + Math.random().toString(16).slice(2) + ".json");
  fs.writeFileSync(
    config,
    JSON.stringify({ extends: path.join(ROOT, "tools/tsconfig.checked.json"), files: files.map((f) => path.resolve(cwd, f)) }),
  );
  try {
    return spawnSync(process.execPath, [path.join(ROOT, "node_modules/typescript/bin/tsc"), "-p", config, ...extra], { cwd: ROOT, encoding: "utf8" });
  } finally {
    fs.rmSync(config, { force: true });
  }
}
module.exports = { checkedTsc };
if (require.main === module) {
  const run = checkedTsc(process.argv.slice(2));
  process.stdout.write(run.stdout || "");
  process.stderr.write(run.stderr || "");
  if (run.status == null) {
    const reason = run.error?.message || run.signal || "no exit status";
    process.stderr.write("TypeScript did not complete: " + reason + "\n");
  }
  process.exitCode = run.status ?? 1;
}
