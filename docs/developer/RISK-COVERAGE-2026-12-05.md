# Risk-weighted coverage and mutation review (December 5, 2026)

Item 1 of the December 5 remaining-improvements backlog: branch coverage and mutation testing aimed at the decisions
whose failure would leak a session, publish a wrong or partial record, lose a legal hold, replace an original PDF or
restore the wrong data. Everything here is diagnostic evidence from synthetic data. It is not City, native Windows/SMB,
accessibility or legal acceptance, and it does not replace the exact-head Full gate.

## Source and method

- **Coverage source:** `4b4ca818920bddef99f6969499316dfdf433bf08` (main, clean checkout), measured with
  `tools/measure_coverage.py --workers 2` in a temporary copy. All 509 suites ran, 14 of them browser-class and serial;
  none failed under instrumentation. Every maintained file is in its denominator, including files no suite executes.
- **Not measured:** code executing inside Chromium (browser suites and production-page workflows) and developer
  JavaScript in `tools/*.cjs`. Browser-side decisions below are covered only to the extent Node suites execute them.
- **Mutation source:** the pilot (`tools/mutation_pilot.py`, catalog `tools/mutation-pilot.json`) on the commit that
  adds this report's tests and mutants (`451babb16b96f0f76228f274b6aa17ab043c0c86`, clean). Each mutant is applied alone in a temporary copy after its listed suites
  pass unmutated; this checkout is never mutated. Outcomes are reported separately: killed, survived, timeout, invalid.
- **Review:** every uncovered line in the eight critical areas' owners was read by hand and classified as a real gap
  (now tested), defense in depth (unreachable from current callers but kept deliberately), or native-only (needs the
  Windows/SMB exercise in backlog item 5).

## Coverage by critical area (before this change)

Statements and branches are actual fractions over the owners listed; the group totals are in the second table.

| Area                                        | Owners                                                                                                                                                                                            |      Statements |        Branches |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------: | --------------: |
| Authorization and private-session bootstrap | `server.py`, `handler_posts.py`, `helper_session.py`, `helper_requests.js`                                                                                                                        | 566/664 = 85.2% | 154/201 = 76.6% |
| Helper proof, reuse and shutdown            | `desktop_launch.py`, `launch.py`                                                                                                                                                                  | 444/531 = 83.6% | 109/150 = 72.7% |
| Integrity verification                      | `case_integrity.py`, `integrity_verification.py`, `integrity_anchors.py`, `record_integrity.js`                                                                                                   | 586/621 = 94.4% | 222/252 = 88.1% |
| Shared save, merge and idempotent retry     | `case_store.py`, `store_files.py`, `shared_case_storage.js`, `pending_case_saves.js`, `record_commit.js`, `case_store_port.js`                                                                    | 672/721 = 93.2% | 233/259 = 90.0% |
| Atomic notice/citation publication          | `integrity_publication.py`, `publication_validation.py`, `issuance_validation.py`, `publication_preparation.js`, `publication_workflow.js`, `correction_preparation.js`, `correction_workflow.js` | 697/746 = 93.4% | 404/451 = 89.6% |
| Citation pricing and legal holds            | `citation_pricing.py`, `pricing_validation.py`, `pricing_amounts.py`, `authoring_validation.py`, `cash_validation.py`, `citation_disposition.js`                                                  | 655/668 = 98.1% | 302/321 = 94.1% |
| Immutable PDF filing                        | `pdf_filing.py`, `artifact_store.py`                                                                                                                                                              | 236/256 = 92.2% |  88/104 = 84.6% |
| Recovery and restore                        | `integrity_admin.py`, `draft_backups.py`, `case_recovery.js`, `case_recovery_checks.js`, `automatic_recovery.js`                                                                                  | 373/413 = 90.3% | 190/213 = 89.2% |

| Language   | Group     | Files (unexecuted) |          Statements |           Branches |
| ---------- | --------- | -----------------: | ------------------: | -----------------: |
| JavaScript | runtime   |            234 (2) | 13764/16304 = 84.4% | 9457/11030 = 85.7% |
| JavaScript | highRisk  |             16 (0) |   1373/1470 = 93.4% |    817/905 = 90.3% |
| Python     | runtime   |             62 (0) |   6810/7354 = 92.6% |  2312/2642 = 87.5% |
| Python     | developer |             34 (2) |   2457/3011 = 81.6% |   794/1034 = 76.8% |
| Python     | highRisk  |             47 (0) |   5537/5934 = 93.3% |  1966/2218 = 88.6% |

The Python high-risk group did not include the launcher and session-file owners. `helper_session.py`,
`desktop_launch.py` and `launch.py` are now in it (`tools/coverage-groups.json`); `launch.py` at 188/230 statements and
52/76 branches will lower the group's next measurement, and most of its gap is native (below).

Coverage was not re-measured after this change. The new tests execute the lines listed as unexecuted below, apart from
the browser-only and native-only ones; the next diagnostic measurement will show the actual fractions.

## Critical-decision checklist

"Pinned by" names the test that fails when the decision is removed or inverted. Tests in
`tests/unit/audit_critical_decisions.py` are new; the others existed.

### Authorization and private-session bootstrap

| Decision                                                                                      | Before                                                                                               | Pinned by                                                                                                                                                                                                                                             |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Host allowlist, Origin and `Sec-Fetch-Site` on every request (`_guard_read`)                  | covered; mutants `auth-host-allowlist`, `auth-origin`, `auth-fetch-site` killed                      | `audit_r50_session.py`, `audit_helper.py`, `audit_desktop_exit.py`                                                                                                                                                                                    |
| Token compared in constant time and must match exactly, ASCII only                            | non-ASCII branch (server.py 456–457) unexecuted                                                      | `Authorization.test_a_token_must_match_exactly` (empty, prefix, suffix, truncated, non-ASCII)                                                                                                                                                         |
| Bootstrap secret releases the session token only for exactly `{}`                             | **mutant `auth-bootstrap-secret` survived**; invalid-body branch (handler_posts.py 54–56) unexecuted | `test_the_bootstrap_secret_releases_the_session_only_for_an_empty_json_object`                                                                                                                                                                        |
| Administration routes refuse before reading the case folder                                   | handler_posts.py 32–48 unexecuted                                                                    | `test_administration_routes_refuse_before_reading_the_case_folder`                                                                                                                                                                                    |
| Every write is JSON, even with a valid token                                                  | **mutant `auth-write-json-only` survived**                                                           | `test_a_write_with_the_session_token_still_needs_a_json_body` (real HTTP) and the direct `_guard` test                                                                                                                                                |
| Write guard repeats Host/Origin/fetch-site checks                                             | server.py 642/646/649 unexecuted; **`auth-write-host` survived**                                     | defense in depth: `do_POST` runs `_guard_read` first, so the mutant is equivalent at current callers. `test_the_write_guard_refuses_foreign_context_on_its_own` calls `_guard` directly so a later change to the read guard cannot open a write route |
| Session file must be a private regular file, never a link; a damaged master is never replaced | helper_session.py 61, 81 unexecuted                                                                  | `SessionFile` tests (POSIX; Windows ACLs need item 5)                                                                                                                                                                                                 |

### Helper proof, reuse and shutdown

| Decision                                                                                                                        | Before                                                                                                         | Pinned by                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Status proof is an HMAC over a purpose prefix and the challenge                                                                 | **mutant `proof-domain` survived**: the launcher and helper share one function, so both sides changed together | `HelperProof.test_the_status_proof_is_bound_to_its_own_purpose` (independently computed known answer) |
| Proof compared in constant time; challenge shape; reuse only of a confirmed helper; shutdown only with proof                    | mutants `proof-compare`, `proof-challenge-shape`, `proof-reuse`, `proof-shutdown`, `proof-open-window` killed  | `audit_desktop_launch.py`, `audit_checked_python.py`                                                  |
| A non-helper readiness answer (non-200, non-object, text) is neither versioned nor confirmed                                    | desktop_launch.py 360, 365 unexecuted                                                                          | `LauncherReadiness`                                                                                   |
| Native start-up: hidden helper start, browser window, desktop shortcut, Windows message box, hand-off to the installed launcher | `launch.py` and parts of `desktop_launch.py` unexecuted                                                        | **native-only**; requires the Windows/SMB exercise (backlog item 5)                                   |

### Integrity verification

| Decision                                                                                                                                                                           | Before                                                                     | Pinned by                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Record hash, chain, daily digest and protected receipt verification; torn receipt named                                                                                            | covered; existing catalog mutants killed; `integrity-receipt-label` killed | `audit_storage_fault_messages.py` and integrity suites                                                                              |
| Pending integrity transaction: altered baseline, file name or record hash, and an outside case change, are never completed; a direct publish is refused until the intent completes | integrity_publication.py 63, 65, 67, 99, 114, 120 unexecuted               | `PendingTransaction.test_a_changed_intent_or_case_is_never_completed` (real interrupted schema 4→5 registration, then exact resume) |
| Browser banner for a pending transaction and the "shared check unavailable" state                                                                                                  | record_integrity.js 162–163, 287 unexecuted in Node                        | browser-only; not measured                                                                                                          |

### Shared save, merge and idempotent retry

| Decision                                                                        | Before                                                | Pinned by                           |
| ------------------------------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------- |
| Idempotent retry returns the committed result; a conflicting retry is refused   | mutant `save-retry-conflict` killed                   | `audit_r28_helper.py`, store suites |
| A lock is released only by its owner; malformed metadata never permits deletion | `lock-release-owner`, `lock-release-malformed` killed | `audit_storage_fault_messages.py`   |
| A lock removed by an administrator during the operation still releases cleanly  | store_files.py 133–134 unexecuted                     | `SharedLocks`                       |
| The release gate is checked again under the lock                                | `lock-gate-recheck` killed                            | existing suites                     |
| Schema 5 requires the helper (browser)                                          | shared_case_storage.js 131–133 unexecuted in Node     | browser-only; not measured          |

### Atomic notice/citation publication

| Decision                                                       | Before                                                                           | Pinned by                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Item identities and numbers are unique                         | publication_validation.py 32 unexecuted                                          | `Publication.test_items_need_distinct_identities_and_numbers`                                                                                                                                                                                                                             |
| A new citation selects only outstanding items                  | publication_validation.py 191 unexecuted; `publish-selection` killed             | `test_a_new_citation_selects_only_outstanding_items`                                                                                                                                                                                                                                      |
| A compliance letter cannot close unresolved items              | publication_validation.py 180: defense in depth (visit validation refuses first) | `test_a_compliance_letter_cannot_close_unresolved_items`                                                                                                                                                                                                                                  |
| A citation's issuance group must be the one its notice carries | **mutant `publish-notice-group` survived**                                       | `test_only_the_notice_named_by_an_issuance_group_can_carry_its_citation`. Defense in depth: with the check removed, the current-document rule still refuses a second citation, so the effect was a wrong refusal reason rather than an accepted record; the test pins the specific reason |

### Citation pricing and legal holds

| Decision                                                   | Before                                                   | Pinned by                                                                                                                                      |
| ---------------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| A mandatory-appearance charge carries no deposit (pricing) | **mutant `hold-mandatory-deposit` survived: real gap**   | `MandatoryAppearance.test_pricing_and_authoring_both_refuse_a_deposit`, every mandatory entry in the current schedule, amounts `50.00` and `0` |
| The same hold at authoring (version 8+)                    | **mutant `hold-mandatory-authoring` survived: real gap** | same test through `case_store.validate_authoring`                                                                                              |
| Windows, tiers, overrides, staged history                  | existing catalog mutants killed                          | pricing suites and differential fuzzing                                                                                                        |

### Immutable PDF filing

| Decision                                                                                       | Before                                                                    | Pinned by                                                                            |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| A different PDF under an existing name is refused; a link is refused; the checksum is verified | `pdf-different-bytes`, `pdf-link-refusal`, `pdf-verified-checksum` killed | `audit_pdf_publication.py`, `audit_pdf_post_rules.py`, `audit_r40_pdf.py`            |
| A PDF written by another program during filing is never replaced                               | pdf_filing.py 175 unexecuted; `pdf-race-conflict`                         | `PdfOriginals.test_a_pdf_written_by_another_program_during_filing_is_never_replaced` |
| A verified copy needs a plain document identity                                                | pdf_filing.py 207 unexecuted; `pdf-identity-tag`                          | `test_a_verified_copy_needs_a_plain_document_identity`                               |

### Recovery and restore

| Decision                                                                                    | Before                                                                                      | Pinned by                                                                        |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Administrator recovery refuses a valid record and writes nothing                            | integrity_admin.py 28 unexecuted; **`restore-admin-valid-record` survived**                 | `Recovery.test_administrator_recovery_refuses_a_valid_record_and_writes_nothing` |
| Recovery needs explicit confirmation; install paths stay inside the install                 | `restore-admin-confirmation`, `restore-install-path` killed                                 | existing suites                                                                  |
| Draft backups are found only by plain 32-hex identities; checksum and identity are verified | draft_backups.py 29 unexecuted; `restore-backup-checksum`, `restore-backup-identity` killed | `test_draft_backup_locations_take_only_plain_identities` and existing suites     |
| Recovery envelope version                                                                   | catalog entry `policy-recovery-version` was invalid (code moved)                            | repointed to `case_recovery_checks.js`; `audit_policy_mirrors.py`                |

## Mutation results

| Run                                    | Source    | Mutants | Killed | Survived | Timeout | Invalid |
| -------------------------------------- | --------- | ------: | -----: | -------: | ------: | ------: |
| Before: existing catalog               | `4b4ca81` |      46 |     41 |        0 |       0 |       5 |
| Before: new risk-weighted mutants      | `4b4ca81` |      33 |     25 |        8 |       0 |       0 |
| After: full catalog with the new tests | `451babb` |      79 |     79 |        0 |       0 |       0 |

No listed suite failed unmutated in either run. The eight survivors and their classification:

| Mutant                       | Classification                                                 | Killed by                                    |
| ---------------------------- | -------------------------------------------------------------- | -------------------------------------------- |
| `auth-bootstrap-secret`      | missing assertion                                              | bootstrap test                               |
| `auth-write-json-only`       | missing assertion                                              | JSON-only HTTP test and direct `_guard` test |
| `auth-write-host`            | equivalent at current callers (defense in depth)               | direct `_guard` test                         |
| `proof-domain`               | missing assertion (both sides shared one function)             | known-answer proof test                      |
| `publish-notice-group`       | defense in depth; refusal reason changed, record still refused | issuance-group membership test               |
| `hold-mandatory-deposit`     | missing assertion (legal hold)                                 | mandatory-appearance test                    |
| `hold-mandatory-authoring`   | missing assertion (legal hold)                                 | mandatory-appearance test                    |
| `restore-admin-valid-record` | missing assertion                                              | valid-record recovery test                   |

### Catalog drift

Five existing mutants were **invalid** on `4b4ca81`: the decisions they guard had moved in earlier file splits, so
the pilot could not apply them and silently stopped checking those decisions.

| Mutant                                                          | Moved to                                                                                  |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `store-owner-mailing-lines`                                     | `helper/authoring_validation.py` (now compares against `_allowed_owner_lines(case, raw)`) |
| `policy-recovery-version`                                       | `app/modules/case_recovery_checks.js` (`recoveryEnvelopeValid`)                           |
| `editor-fixed-case-number`                                      | `app/modules/editor_events_input.js`                                                      |
| `editor-gesture-current-document`, `editor-gesture-current-dom` | `app/modules/editor_events_register.js`                                                   |

Each keeps its original intent and suites. `MutationCatalog.test_every_mutant_applies_exactly_once_and_names_existing_suites`
now runs in every gate, so a later move fails the gate instead of turning a mutant invalid unnoticed.

## Findings and limits

- **Real gaps closed by tests (no application change needed):** the mandatory-appearance no-deposit hold in pricing
  and authoring, the bootstrap secret's exact-body rule, JSON-only writes with a valid token, the status proof's
  purpose prefix, and refusal of recovery on a valid record. In every case the code was correct; nothing pinned it.
- **Defense in depth, kept deliberately:** the write guard's repeated Host/Origin/fetch-site checks and the issuance
  group's notice-side comparison. Their mutants are equivalent at current callers; the tests pin them directly so a
  change elsewhere cannot silently remove a layer.
- **No application defect was found** in the eight areas. No legal wording, hold, identity, snapshot, receipt or PDF
  original changed.
- **Not measured or not closed here:** code executing inside Chromium; Windows ACLs on the session file; native
  launcher, shortcut and hidden-helper start-up; SMB share behavior. These need backlog item 5 on a Windows machine.
