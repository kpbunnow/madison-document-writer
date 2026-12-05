# Typed cohort: recovery backups from producer to helper (December 5, 2026)

Item 3 of the December 5 remaining-improvements backlog: continue typed producer/consumer cohorts. This cohort is the
automatic recovery backup: what the browser sends to the helper so unfinished work survives a lost device. This is
development evidence on synthetic data, not City, native or legal acceptance.

## The producer/consumer chain

| Step                       | Owner                                                     | Contract                                                                 |
| -------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------ |
| Draft input                | `draftBundle` service (draft persistence)                 | `Pick<DraftBundle, "integrityRecords" \| "docs" \| "reinsp" \| "seq">`   |
| Producer                   | `automatic_recovery.recoveryJobs()`, `recoverySnapshot()` | returns `RecoveryJob[]`, each holding one `RecoveryBackup` envelope      |
| Scheduler state            | `recovery_state.RECOVERY_NEXT`, `RECOVERY_BUSY`           | `RecoveryJob[] \| null`, `boolean`                                       |
| Sender                     | `automatic_recovery.backupUnfinished(jobs)`               | takes `RecoveryJob[]`, sends each through the checked `helperJSON`       |
| Consumer (runtime, Python) | `draft_backups._checked_backup`, `backup_location`        | exactly `{workspace, case, backup}`, format and version 1, same identity |

`state.d.ts` now declares `RecoveryJob`, `RecoveryBackup`, `RecoveryBundle`, `DraftBundle`, `RecordAttempt` and the
reinspection `WalkProgress` that the bundle carries. `RecoveryBackup.format` and `version` are literal types, and a job
has exactly the helper's three fields.

## Typing scope

`tools/checked-js.json` lists **36 of the 234 browser modules** in `app/modules` (previously 35), plus the two
declaration files `state.d.ts` and `build_flags.d.ts`. The added entry is `automatic_recovery.js`; `recovery_state.js`
was already an entry. Measured with `checkedTsc(entries, ["--listFilesOnly"])`: the checker reads 36 browser modules,
every one an entry opting in with `// @ts-check`, so no unlisted module is checked by import alone. Python remains three
of the 62 helper modules (`tools/mypy.ini`; unchanged here). This is a bounded cohort, not whole-program typing.

## Findings

Typing the real implementation found four defects in the contracts and two in behavior:

1. `recovery_state.js` was a checked entry, but its frozen accessor object carried no type, so the checker read every
   setter as read-only. No checked caller wrote to it, so nothing failed. It now carries the same `Pick<WriterStore, …>`
   annotation as the other state boundaries, and a wrong write (`RECOVERY_BUSY = "yes"`) is rejected at the caller.
2. `WorkBuffer` did not declare `walk`, which draft persistence and automatic recovery both read and write.
3. `RECOVERY_NEXT` was `Record<string, unknown>[]`, which accepted any object as a backup job.
4. `RECORD_ATTEMPTS` was `Record<string, unknown>`, so its `cid` lookups were untyped.
5. **Malformed stored case identity.** A stored case key that is not a string, such as `["dd…d"]`, passed the identity
   pattern by string conversion. The browser then sent the array, and the helper refused that case's backup on every
   attempt ("Invalid backup case identity"). Now a non-string identity is replaced with a fresh one and stored, just as
   a missing or malformed string already was.
6. **Non-Error failure text.** When the transport threw something other than an `Error`, the recovery status read
   "QA-1: undefined". It now reports the thrown value's text.

Both behavior changes were confirmed against the original module and are pinned by the new suite. A valid stored
identity is kept, and an unreadable identity map still yields no identity and leaves the stored text unchanged.

## Verification

`tests/unit/audit_checked_recovery_cohort.js`:

- **Strict checker success.** It compiles the real composition: the checked `createHelperRequests` transport, the
  producer, the scheduler state, `WORK.walk` and `RECORD_ATTEMPTS`. Nothing is stubbed by a declaration.
- **Wrong calls and results at the caller.** It runs 12 probes. Each must fail with an error at the probe's own line,
  not in the shared composition. The probes cover an extra job field, a missing backup, a wrong format, version 2, a null
  workspace, `RECOVERY_NEXT = [{}]`, a non-boolean busy flag, jobs assigned to `number[]`, a numeric case identity, a
  missing transport, a non-record walk, and a non-record attempt.
- **Runtime parity with the helper.** It bundles the producer from source and produces two jobs (a case backup and an
  import backup, with the walk context). It passes those jobs, unchanged, to the helper's own
  `draft_backups._checked_backup` and `backup_location` in Python. A job with an extra field, or one whose identity
  differs from its location, is refused with the helper's own messages.
- **Legacy data and failures.** It covers findings 5 and 6, plus the preserved valid-identity and unreadable-map
  behavior.

The existing recovery suites pass unchanged: automatic recovery, case recovery and its continuation and integrity
suites, replacement continuation, selection, state, validation parity, history and events. The startup-order and
live-replacement checks in `audit_recovery_state.js` and the state-boundary suites still hold for the annotated
accessors, which still read the root store at use time.

## Limits

- **Draft persistence is not typed.** Draft persistence produces the bundle, and typing it honestly gives 18 errors.
  `restoreDrafts` uses the value it reads back from the device database as a `DraftBundle` with no shape check. Typing
  it without a cast needs that runtime check, which changes how a malformed stored draft is restored. That is a recovery
  behavior decision for its own reviewed change, so the cohort types only the fields the producer consumes.
  [The follow-up](DRAFT-RESTORE-CHECKS-2026-12-05.md) adds that runtime check.
- The helper side is checked at runtime, not by mypy: `draft_backups.py` is not in the Python cohort.
- Opaque record content (documents, cases, events) stays open, as before. The helper and the integrity verifier, not
  these declarations, validate it.
- Code running inside Chromium is exercised by the existing browser suites, not by this test.
