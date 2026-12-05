# Checked state, services and Python interfaces

Strict checking is a development gate. Runtime validation, integrity verification, legal holds and the helper's
publication rules retain authority over records and issued documents. A type declaration never makes a received
request or response trusted.

## JavaScript

`tools/checked-js.json` lists the strict entry points. The checker also follows their imports. Run a production build
first so generated policy modules exist, then run `node tests/unit/audit_checked_contracts.js`. The suite compiles all
entries and rejects deliberately wrong calls at actual exported boundaries. Every entry opts in with `// @ts-check`;
explicit `any`, casts and suppression comments are refused.

The workspace, editor, startup, import, recovery and catalog views read the existing root store at use time. Their
getters/setters never initialize or cache state. `state.d.ts` describes the valid runtime values; startup order and
replacement identity remain covered by the existing state-boundary suites. In particular, `IDBCONN` is the cached
`Promise<IDBDatabase>`, not the open database. The device database service returns opaque stored values and typed
database promises, valid key arguments and boolean write outcomes.

The shared-storage service has explicit peer contracts for helper reads, case writes, committed acknowledgments,
legacy writable folders and read-only helper folder entries. Its transport still performs verification and the helper
still validates publication. Storage errors remain opaque where the existing API retained their fields; annotations
do not coerce those error payloads. Cached catalog reviews are narrowed by the existing validation rules before
publication into device state. Unsubmitted forms retain their original opaque values for recovery/error reporting.

Automatic recovery is checked from producer to helper: `recoveryJobs()` returns `RecoveryJob` values whose envelope
format and version are literal, `recoveryState.RECOVERY_NEXT` holds only those jobs, and `backupUnfinished` sends them
through the checked helper transport. `audit_checked_recovery_cohort.js` passes the bundled producer's real jobs to the
helper's own request check (`draft_backups._checked_backup`). See
[the recovery cohort record](TYPED-RECOVERY-COHORT-2026-12-05.md). Device draft restore checks the stored bundle's
shape at runtime (`draft_bundle_checks.js`, a checked entry) before applying any of it; `draft_persistence.js` itself
remains unchecked ([restore checks](DRAFT-RESTORE-CHECKS-2026-12-05.md)).

## Python

Install the normal frozen development requirements. `requirements-dev.txt` pins and hash-checks
mypy 1.19.1 and its exact dependencies. These dependencies are never
deployed. The helper itself imports only the standard-library typing interfaces.

Run:

```sh
python tools/build.py
python -m mypy --config-file tools/mypy.ini
python tests/unit/audit_checked_python.py
```

The strict cohort is `helper/json_numbers.py`, `helper/runtime_paths.py` and `helper/helper_session.py`. It covers
unknown JSON values, finite-number parsing, resource and deployment path interfaces, process window flags, private
session files, token creation/reads and challenge proofs. JSON parsing returns `object` until runtime validation
establishes a more specific fact. Both `strict` and the explicit/unimported-Any refusals are enabled; ignored errors
and shadow `.pyi` files are refused by the contract audit. Incremental checking is disabled.

`tools/run_tests.py` runs mypy as a mandatory static check before regressions. Missing checker installation or any
typing failure fails the gate. The contract audit checks both the host and Windows-target platform, proves ordinary
callers compile and rejects eight wrong calls or result assignments with diagnostics at those caller files.

## Scope limits and further expansion

This is a bounded interface cohort, not whole-program typing. Core initialization, remaining event/service wiring,
other Python helper owners and opaque persisted data still need their existing runtime guards and further reviewed
typing increments. Preserve behavior and exact failure/effect order when adding annotations; use current/retained
owner parity tests and actual request/response consumers. Do not add casts, permissive stubs or broad suppression
settings to make a cohort compile. Keep statement/branch coverage and type-checking scope reported separately.
