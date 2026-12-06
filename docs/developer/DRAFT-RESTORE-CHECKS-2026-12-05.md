# Device draft restore checks (December 5, 2026)

A follow-up to [the recovery cohort record](TYPED-RECOVERY-COHORT-2026-12-05.md), which found that `restoreDrafts`
used the value read back from the device database as a draft bundle without checking its shape. This change reviews
draft save and restore (`draft_persistence.js`) and fixes what that review found. This is development evidence on
synthetic data, not City, native or legal acceptance.

## What the review found

Restoring applies a stored bundle in steps, in this order: working context, record attempts and save checkpoints, then
cases, history, retained integrity records and finally the drafts. Only case identities were checked before the first
step. Run against the original module, these damaged bundles produced:

| Stored part                       | Original result                                                                               |
| --------------------------------- | --------------------------------------------------------------------------------------------- |
| `docs: {}`                        | startup failed with a TypeError **after** cases and the working context were already replaced |
| `events: { c1: {} }`              | the same partial replacement, then a TypeError                                                |
| `docs: [null]`                    | restored: a `null` draft entered the document list                                            |
| `work: "text"`                    | restored: the work buffer became text (a TypeError in the browser's strict modules)           |
| `recordAttempts: { a: null }`     | restored: a `null` attempt that later lookups read as a record                                |
| `seq: NaN`                        | restored: the record counter became `NaN`                                                     |
| docs without an `id`              | restored: a draft with no identity                                                            |
| two legacy cases without a number | the second was dropped, because `undefined === undefined` counted as the same case number     |

Saving was found sound. The write is queued after earlier writes, a failed device write reports `false` rather than
throwing, a newer save's status is not overwritten by an older one, and saving is refused until restore has finished.

## What changed

- New `app/modules/draft_bundle_checks.js` (strictly checked, no imports; the strict list is now 37 of 235 browser modules): `draftBundleFault(value)` names the first
  damaged part that restoring would apply, or returns `""`.
- `restoreDrafts` checks the bundle before applying anything. A damaged bundle is refused with "Saved workspace contains
  <part>. Stored data has been kept for recovery.", exactly as an invalid case identifier already was. The workspace is
  unchanged, the stored value is untouched, and startup reports the failure and refuses to save, so the data remains
  available for recovery.
- The record counter is adopted only when it is a finite number.
- A legacy case without a number matches existing cases by identity only.

The behavior for these is unchanged:

- A missing bundle, or one that is not a record: ignored.
- A bundle without cases: only its working context is restored.
- Absent or empty parts: no change.
- History entries without an identity: skipped.
- A non-record `checkpoints` value: ignored.
- Extra fields and record content: left open.
- The existing case-identifier refusal: unchanged.

Retained integrity records stay opaque to draft persistence. Since PR #657 the record-integrity owner checks them
before anything is applied (`validateRestore`), so a damaged value is refused whole like the other parts. The same
change requires a document draft's `items` to be a list of records.

## Verification

- `tests/unit/audit_draft_restore_checks.js` covers:
  - Twenty-eight damaged variants, each refused with the workspace and the stored value unchanged and nothing restored
    or rendered. Twenty-four come from this change; PR #657 added three damaged integrity values and a document draft
    whose items are not records.
  - The real producer's `draftBundle()` output: accepted, and restored in full.
  - Legacy and absent parts.
  - The record counter.
  - Legacy numberless cases.
  - A wrong use of the check's result, rejected at its caller by the strict checker.
- Five new mutation-pilot mutants (`draft-restore-*`), all killed.
- The existing draft, recovery and storage suites pass unchanged. `audit_module_boundaries.js` lists the new leaf
  dependency.

## Limits

- `draft_persistence.js` itself is not in the strict list. Its stored value is still untyped where it is applied, and
  legacy cases restored without a number do not meet the workspace's case contract (`number: string`). Typing it
  honestly needs a reader that returns narrowed parts, not annotations.
- A stored case whose number matches a different case already in the workspace is still skipped, and its drafts keep
  their original case identity. Mapping them to the matching case is a separate decision.
