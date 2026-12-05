# Helper facade and control-flow review (December 5, 2026)

Item 4 of the December 5 remaining-improvements backlog: review the remaining low-MI helper files (`case_store.py`,
`server.py`, `case_projection.py`) and the last Ruff C901 exception (`store_files.file_lock`). The item credits
demonstrably simpler decisions and clearer maintenance tasks, not moved imports or files split to change a number.
This is diagnostic and maintenance evidence on synthetic data, not City, native or legal acceptance.

## Measurements

Measured with `python tools/measure_maintainability.py` and the pinned analysis environment, on main `1ecdad9` (before)
and this branch (after). Radon and Ruff C901 are separate tools, reported separately. MI is for Python only.

| File                        |  Default MI | Comment-inclusive MI | Code-only MI |    SLOC | Radon module complexity |
| --------------------------- | ----------: | -------------------: | -----------: | ------: | ----------------------: |
| `helper/case_store.py`      |       15.44 |                12.65 |          0.0 |     477 |                     155 |
| `helper/case_projection.py` |       16.25 |                 8.72 |          0.0 |     412 |                     157 |
| `helper/server.py`          | 19.86→20.84 |          16.22→17.02 |          0.0 | 648→646 |                 136→132 |
| `helper/store_files.py`     | 45.74→47.32 |          36.77→37.43 |  27.22→26.89 | 155→158 |                   38→40 |

| Function (Radon complete series)     | Before | After |
| ------------------------------------ | -----: | ----: |
| `store_files.file_lock`              |     14 |     6 |
| `store_files.file_lock.remove_owned` |      6 |     — |
| `store_files._lock_blocked`          |      — |     4 |
| `store_files._remove_owned`          |      — |     6 |
| `store_files._write_lock_owner`      |      — |     3 |
| `server.Handler._guard_read`         |     16 |    11 |
| `server.Handler._guard`              |      9 |     4 |
| `server.local_page_refusal`          |      — |     7 |

Whole program:

- **Ruff C901 findings above 10:** 1 before, 0 after. `tools/complexity-baseline.json` is lowered to zero, and the
  ratchet now holds that.
- **Combined Python series:** functions above Radon 10 went from 114 to 113 and the maximum stays 16. Mean MI went from
  42.37 to 42.40 (default), from 37.41 to 37.42 (comment-inclusive) and stayed at 30.70 (code-only).
- **Code-only MI zero:** still the same three files.

Code-only MI reaches zero for these files because of their size (Halstead volume and SLOC), not because of any one
function. Splitting them only to move that number is outside this item.

## What changed

1. **One local-page rule.** The read guard (`_guard_read`) and the write guard (`_guard`) each held their own copy of
   the same three checks: a loopback Host, no foreign Origin and no cross-site fetch. Changing the allowed origins
   meant editing both. `server.local_page_refusal(headers)` now owns the rule, and both guards apply it first. It is a
   function of the headers alone, reading `PORT` when called.
2. **One lock-blocking rule.** `file_lock` checked "the recovery gate blocks every other lock; an administration lock
   also blocks case locks" before creating the lock file and again after writing it, as two copies of one expression
   that must stay identical. `_lock_blocked` now owns it. The owned-removal closure became `_remove_owned`, and writing
   the owner metadata became `_write_lock_owner`. The lock protocol is unchanged:
   - the same files, names and metadata;
   - the same O_EXCL create;
   - the same recheck after the fsync;
   - the same removal by file identity on a failed write, and by recorded owner after a late gate;
   - the same retry deadline, message, hold accounting and release.

## Reviewed and left as they are

- **`server._guard_read` (11) and `_pdf` (16).** After the local-page rule, `_guard_read` is one route decision
  (bootstrap, public static and status, or token). `_pdf` is one endpoint flow whose single `except` owns the status
  and log mapping. Splitting either would scatter one decision.
- **`server.py`'s facade imports.** Tests and route mixins read these names through `server`, and the item requires
  facade identities to be kept.
- **`case_store.save_summary`, `_has_priced_citation` and `validate_record_changes`.** Each is a linear, documented
  check under the case lock. Their complexity comes from defensive type tests on stored data, not from duplicated
  decisions.
- **`case_projection.py`.** It is a deliberate one-file mirror of the browser's `summarize()`, kept with JavaScript
  semantics, and `audit_case_projection` compares the two. Its `continuing_items` and `active_restrictions` look like
  the store's (`case_store.continuing_items`, `special_documents.active_restrictions`). They are different authorities:
  the projection reproduces the browser's summary, ordering by `recordedAt` with JavaScript truthiness, while the store
  validates publication, ordering by `_eventId`. Merging them would change one of the two behaviors.
- **"Reporting Index".** The folder name is written as a literal in four helper modules. It is a stable stored name;
  collecting it into a constant would be a rename, not a simpler decision.

## Verification

- New `tests/unit/audit_helper_shared_rules.py`:
  - Both guards answer exactly as the rule does over 16 header forms, 9 of them refused.
  - Each guard keeps its own later checks, and the rule reads the current port.
  - No helper module holds a second copy of the rule.
  - The lock-blocking truth table.
  - A gate raised during the metadata write gives the new lock back.
  - Owned removal never removes another owner's lock.
  - A failed metadata write removes that same file.
- One-off comparison: the new guards gave the same answers as main's original guard functions on 384 combinations of
  headers, content type, token, route and method.
- Suites that pass unchanged:
  - `audit_critical_decisions.py`, `audit_helper.py`, `audit_r50_session.py`, `audit_desktop_exit.py`
  - `audit_server_reporting.py`, `audit_helper_route_refusals.py`
  - `audit_pinned_controls.py`, `audit_case_save_phases.py`, `audit_storage_fault_messages.py`
- Mutation pilot: four existing mutants were repointed to the moved text with their original intent (`auth-host-allowlist`,
  `auth-fetch-site`, `auth-write-host` — the write guard applying the rule — and `lock-gate-recheck`). One mutant was
  added, `auth-read-local-page`. All 11 server and lock mutants were killed.

## Limits

- Code-only MI is still zero for the three files. Reaching a non-zero value would mean splitting cohesive owners by
  size.
- Windows/SMB behavior of the lock (for example, creating a file whose deletion is still pending) is item 5, which
  needs a native machine. This change does not alter it.
