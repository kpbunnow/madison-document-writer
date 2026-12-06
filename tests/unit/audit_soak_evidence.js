/* Actual soak completion guard against changes in an isolated synthetic Git repository. */
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  { execFileSync } = require("node:child_process"),
  { verifySource, finishReport } = require("../../tools/soak_workspace.cjs");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "dw-soak-source-")),
  git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }),
  hash = (data) => crypto.createHash("sha256").update(data).digest("hex");
try {
  git("init", "--quiet");
  git("config", "user.name", "Synthetic test");
  git("config", "user.email", "synthetic@example.invalid");
  fs.writeFileSync(path.join(root, "source.txt"), "synthetic baseline\n");
  git("add", "source.txt");
  git("commit", "--quiet", "-m", "Synthetic baseline");
  const source = { commit: git("rev-parse", "HEAD").trim(), inputs: { "source.txt": hash(fs.readFileSync(path.join(root, "source.txt"))) } };
  verifySource(root, source);
  assert.throws(() => verifySource(root, { ...source, inputs: {} }), /tracked paths changed/);
  assert.throws(() => verifySource(root, { ...source, inputs: { "source.txt": "0".repeat(64) } }), /input changed/);
  for (const change of ["edit", "add", "stage", "remove", "commit"]) {
    if (change === "edit") fs.writeFileSync(path.join(root, "source.txt"), "changed\n");
    if (change === "add" || change === "stage") fs.writeFileSync(path.join(root, "new.txt"), "new\n");
    if (change === "stage") git("add", "new.txt");
    if (change === "remove") fs.unlinkSync(path.join(root, "source.txt"));
    if (change === "commit") git("commit", "--quiet", "--allow-empty", "-m", "Different commit, identical files");
    assert.throws(() => verifySource(root, source), /diagnostic source (?:commit changed|is no longer clean)/, change);
    git("reset", "--hard", source.commit);
    git("clean", "-fd");
    verifySource(root, source);
  }
  console.log("PASS soak evidence: clean source accepted; changed HEAD, content, paths, staged/untracked files and deletion refused");
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

(async () => {
  const failed = { passed: true, status: "completed" },
    writes = [];
  await assert.rejects(
    finishReport(
      failed,
      Date.now(),
      () => writes.push(structuredClone(failed)),
      async () => {
        assert.equal(writes.length, 0, "no final receipt before cleanup");
        throw Error("controlled browser close failure");
      },
    ),
    /controlled browser close failure/,
  );
  assert.equal(writes.length, 1);
  assert.equal(writes[0].passed, false);
  assert.equal(writes[0].status, "failed");
  assert.match(writes[0].cleanupError, /controlled browser close failure/);
  const passed = { passed: true, status: "completed" },
    completed = [];
  await finishReport(
    passed,
    Date.now(),
    () => completed.push(structuredClone(passed)),
    async () => {
      assert.equal(completed.length, 0);
    },
  );
  assert.equal(completed.length, 1);
  assert.equal(completed[0].passed, true);
  assert.ok(completed[0].completed);
  console.log("PASS soak finalization: cleanup failure records refusal; success is written only after cleanup");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
