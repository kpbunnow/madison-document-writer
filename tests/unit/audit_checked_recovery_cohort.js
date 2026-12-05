/* The recovery-backup cohort is checked from producer to consumers (item 3 of the December 5 backlog).
   automatic_recovery.recoveryJobs() produces RecoveryJob values; the backup scheduler holds them in
   recoveryState.RECOVERY_NEXT, backupUnfinished() sends them, and the helper's /draft-backups/write route
   (draft_backups._checked_backup) accepts exactly that shape at runtime. The checker must accept the real composition
   and reject wrong calls and results at the caller; the bundled producer's real jobs must pass the Python check. */
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  { spawnSync } = require("node:child_process"),
  esbuild = require("esbuild");
const ROOT = path.resolve(__dirname, "../.."),
  dir = path.join(ROOT, "app/modules");
const { entries } = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/checked-js.json"), "utf8"));
const { checkedTsc } = require(path.join(ROOT, "tools/checked_tsc.cjs"));
const source = (name) => JSON.stringify(path.join(dir, name));

for (const name of ["automatic_recovery.js", "recovery_state.js"]) assert.ok(entries.includes("app/modules/" + name), name + " is checked");

const SERVICES = `{
  localStorage: { getItem: () => null, setItem: () => {} },
  RECOVERY_WORKSPACE_KEY: "w", RECOVERY_CASE_KEYS: "k", RECOVERY_WORKSPACE: "a".repeat(32),
  rnd12: () => "0".repeat(16),
  draftBundle: () => ({ integrityRecords: [], docs: [], reinsp: [], seq: 1 }),
  helperJSON,
  setTimeout: (run, ms) => setTimeout(run, ms), clearTimeout: (timer) => { if (timer) clearTimeout(timer); },
  renderRecoveryStatus: () => {},
}`;
const HEADER = `import { createAutomaticRecovery } from ${source("automatic_recovery.js")};
import { createHelperRequests } from ${source("helper_requests.js")};
import { recoveryState } from ${source("recovery_state.js")};
import { editorState } from ${source("editor_state.js")};
const { helperJSON } = createHelperRequests({ recordIntegrity: { verify: async (file, proof) => { void file; void proof; } } });
const api = createAutomaticRecovery(${SERVICES});
const backup = api.recoverySnapshot("c", "b".repeat(32));
void recoveryState; void editorState; void backup;
`;
// The real checked helper transport, the producer and the scheduler state compose without any escape hatch.
const POSITIVE = `${HEADER}
const jobs = api.recoveryJobs();
recoveryState.RECOVERY_NEXT = jobs;
api.backupUnfinished(recoveryState.RECOVERY_NEXT ?? []);
api.backupUnfinished([{ workspace: "a".repeat(32), case: "b".repeat(32), backup }]);
editorState.WORK.walk = { context: "c|v", item: "i" };
editorState.WORK.walk = null;
editorState.RECORD_ATTEMPTS = { attempt: { cid: "c", kind: "correction" } };
`;
const PROBES = {
  "a job carries only the helper's three fields": `api.backupUnfinished([{ workspace: "w", case: "c", backup, extra: 1 }]);`,
  "a job needs its backup": `api.backupUnfinished([{ workspace: "w", case: "c" }]);`,
  "the envelope format is fixed": `api.backupUnfinished([{ workspace: "w", case: "c", backup: { ...backup, format: "other" } }]);`,
  "the envelope version is fixed": `api.backupUnfinished([{ workspace: "w", case: "c", backup: { ...backup, version: 2 } }]);`,
  "a job's workspace is an identity": `api.backupUnfinished([{ workspace: null, case: "c", backup }]);`,
  "the scheduler holds jobs only": `recoveryState.RECOVERY_NEXT = [{}];`,
  "the scheduler busy flag is a flag": `recoveryState.RECOVERY_BUSY = "yes";`,
  "jobs are records, not numbers": `/** @type {number[]} */\nconst wrong = api.recoveryJobs();\nvoid wrong;`,
  "a snapshot is keyed by case identity": `api.recoverySnapshot(7, "k");`,
  "the producer needs a helper transport": `createAutomaticRecovery({ ...${SERVICES}, helperJSON: undefined });`,
  "a walk in progress is a record": `editorState.WORK.walk = 5;`,
  "a record attempt is a record": `editorState.RECORD_ATTEMPTS = { attempt: 5 };`,
};

(async () => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "dw-recovery-cohort-"));
  try {
    const positive = path.join(temporary, "recovery-composition.js");
    fs.writeFileSync(positive, "// @ts-check\n" + POSITIVE);
    const accepted = checkedTsc([positive]);
    assert.equal(accepted.status, 0, "the real recovery composition compiles:\n" + accepted.stdout);
    for (const [name, body] of Object.entries(PROBES)) {
      const file = path.join(temporary, name.replace(/\W+/g, "-") + ".js");
      fs.writeFileSync(file, "// @ts-check\n" + HEADER + body + "\n");
      const result = checkedTsc([file]);
      assert.notEqual(result.status, 0, name + ": the wrong call must be rejected");
      const lines = result.stdout.split("\n").filter((line) => line.includes(path.basename(file) + "(") && /\): error TS\d+/.test(line));
      const headerLines = HEADER.split("\n").length;
      assert.ok(
        lines.some((line) => Number(/\((\d+),/.exec(line)[1]) > headerLines),
        name + ": the error is reported at the probe, not the shared composition:\n" + result.stdout,
      );
    }
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }

  // Runtime parity: the real producer's jobs pass the helper's own request check unchanged.
  const built = await esbuild.build({
    stdin: {
      contents: `export { createAutomaticRecovery } from './automatic_recovery.js'; export { WriterState } from './state.js'; export { rnd12 } from './record_ids.js';`,
      resolveDir: dir,
    },
    bundle: true,
    format: "cjs",
    write: false,
    define: { __TEST_BUILD__: "true" },
    plugins: [
      {
        name: "data",
        setup(b) {
          b.onResolve({ filter: /\/data\// }, (a) => ({ path: path.join(ROOT, "build/generated/modules/data", path.basename(a.path)) }));
        },
      },
    ],
  });
  const box = { exports: {} };
  new Function("module", "exports", built.outputFiles[0].text)(box, box.exports);
  const { createAutomaticRecovery, WriterState: s, rnd12 } = box.exports;
  Object.assign(s, {
    CASES: [{ id: "c1", number: "QA-1" }],
    DOCS: [{ id: "d1", caseId: "c1", type: "notice", draft: true, items: [] }],
    REINSP: [],
    EVENTS: { c1: [] },
    PENDING: [],
    SAVE_CHECKPOINTS: {},
    seq: 3,
    RECORD_ATTEMPTS: {},
    WORK: { entry: { "lookup-number": "QA-2" }, acc: null, recordForms: {}, walk: { context: "c1|v1", item: "i1" } },
    state: { acc: null },
  });
  const stored = {};
  const api = createAutomaticRecovery({
    localStorage: { getItem: (k) => stored[k] ?? null, setItem: (k, v) => (stored[k] = v) },
    RECOVERY_WORKSPACE_KEY: "w",
    RECOVERY_CASE_KEYS: "k",
    RECOVERY_WORKSPACE: "a".repeat(32),
    rnd12, // the real generator, so the identities are the ones the helper sees
    draftBundle: () => ({ integrityRecords: [{ case: { number: "QA-1" } }], docs: s.DOCS, reinsp: [], seq: 3 }),
  });
  const jobs = JSON.parse(JSON.stringify(api.recoveryJobs()));
  assert.equal(jobs.length, 2, "one case backup and one import backup");
  assert.deepEqual(
    jobs.map((j) => [j.backup.number, j.backup.bundle.work.walk?.context ?? null]),
    [
      ["QA-1", "c1|v1"],
      ["Import in progress", "c1|v1"],
    ],
  );
  const tampered = [
    { ...jobs[0], extra: 1 },
    { ...jobs[0], backup: { ...jobs[0].backup, case: "f".repeat(32) } },
  ];
  const python = spawnSync(
    process.env.DW_PYTHON || "python3",
    [
      "-c",
      `import json, sys
import draft_backups
jobs, tampered = json.load(sys.stdin)
for job in jobs:
    draft_backups._checked_backup(job)
    draft_backups.backup_location(job["workspace"], job["case"])
refused = []
for job in tampered:
    try:
        draft_backups._checked_backup(job)
    except ValueError as error:
        refused.append(str(error))
print(json.dumps(refused))`,
    ],
    {
      input: JSON.stringify([jobs, tampered]),
      encoding: "utf8",
      env: {
        ...process.env,
        PYTHONPATH: [path.join(ROOT, "helper"), path.join(ROOT, "build/generated"), process.env.PYTHONPATH || ""].join(path.delimiter),
      },
    },
  );
  assert.equal(python.status, 0, "the helper accepts the producer's jobs:\n" + python.stderr);
  assert.deepEqual(JSON.parse(python.stdout), ["Invalid draft backup request", "Draft backup identity differs from its location"]);

  // Malformed legacy device data: a stored case identity that is not a string (an array passes the identity pattern by
  // string conversion) is replaced rather than sent to a helper that refuses it on every backup; a valid identity is
  // kept; an unreadable map still yields no identity and leaves the stored text alone.
  const valid = "c".repeat(32);
  stored.k = JSON.stringify({ c1: ["d".repeat(32)], c2: valid });
  const repaired = api.recoveryCaseKey("c1");
  assert.match(repaired, /^[a-f0-9]{32}$/);
  assert.deepEqual(JSON.parse(stored.k), { c1: repaired, c2: valid });
  assert.equal(api.recoveryCaseKey("c2"), valid);
  stored.k = "{not json";
  assert.equal(api.recoveryCaseKey("c1"), null);
  assert.equal(stored.k, "{not json");

  // A refused write is reported with its reason, whether the transport threw an Error or another value.
  for (const [thrown, reason] of [
    [new Error("helper offline"), "helper offline"],
    ["helper offline", "helper offline"],
  ]) {
    Object.assign(s, { RECOVERY: {}, RECOVERY_SIGNATURES: {} });
    const failing = createAutomaticRecovery({
      helperJSON: async () => {
        throw thrown;
      },
    });
    await failing.backupUnfinished([jobs[0]]);
    assert.equal(s.RECOVERY.error, "QA-1: " + reason);
    assert.deepEqual(s.RECOVERY_SIGNATURES, {}, "a refused write is retried");
  }

  console.log(
    "PASS checked recovery cohort: real composition compiles; " +
      Object.keys(PROBES).length +
      " wrong calls rejected at the caller; the producer's jobs pass the helper's request check; legacy identities and failures handled",
  );
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
