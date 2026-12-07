# Compatibility and deprecation register

Living register of the historical adapters, retained test hooks and temporary compatibility paths in the program.

- **Purpose.** It records why each path exists, what protects it, and what would have to be true before it could go.
- **It authorizes nothing.** An entry is a decision record, not a deletion request. Removing a path needs its own
  reviewed PR and, where marked, an owner decision.
- **Age is not a reason.** Supported historical readers are not removable because they are old, and no path is
  removed to improve a metric.
- **Format identities** stay centrally owned in `version.json` (see [VERSION-NOTES.md](VERSION-NOTES.md)). Dated
  reports stay unchanged.

**Status:**

- **Permanent:** needed for as long as records of that kind may exist.
- **Temporary:** has a concrete retirement condition.
- **Decision needed:** no retirement condition has been agreed.

## Stored records and formats

| Path | Owner | Consumers / formats | Why retained | Protected by | Status and retirement condition |
| --- | --- | --- | --- | --- | --- |
| Case-file migration from schema 1–3 to the current model | `app/modules/case_migrations.js` | Case files written before schema 4 | Older case files on shares and in backups must still open, with deterministic legacy IDs | `audit_record_rules.js` (repeatable migration; schema 6 refused), `audit_r26.js`, `audit_summary.js` | **Permanent** |
| Helper legacy case reads (schema 2 accepted with `legacy=True`) | `helper/case_shape.py` | Pre-schema-3 records during reads and scans | Same as above, on the helper side. `scan_legacy_cases.py` reports them | `audit_r25_helper.py`, `audit_auxiliary_metadata.py`, `audit_case_shape_parity.py` | **Permanent** |
| Legacy integrity status for records before schema 5 | `app/modules/record_integrity.js` (`legacyIntegrityStatus`) | Schema 3–4 records without integrity proof | Shown as legacy, never as verified | Mutation-pilot mutants on `record_integrity.js`; integrity suites | **Permanent** |
| Authoring-version rules (`authoringVersion >= n` in validation and rendering) | `helper/authoring_validation.py`, `cash_validation.py`, `app/modules/document_rules.js`, `document_render_*` | Issued documents of every authoring version (now 16) | Every document keeps the rules and layout it was issued with | Frozen print references (`tests/fixtures/reference/R49-print-golden.json`, `R51-authored-print-golden.json`, `R53-extension-rendering.json`), `audit_authoring*.py`, `authoring_expectations.cjs` | **Permanent** |
| Four-copy citation packets and the legacy four-copy fallback | `app/modules/document_types.js`, `document_rules.js`, `presentation_format.js` | Citations issued before the three-copy change (2026-11-16) and their corrections | Issued packets and their corrections keep their frozen copy set | `audit_feature_citation_packets.js`, `audit_print_job_rules.js`, `audit_citation_review_templates.js` | **Permanent** |
| Earlier Reporting Index summary versions (below 6) | `app/modules/reports_services_rows.js` (`summaryOutdated`), `helper/case_projection.py` | Summaries written by earlier releases | Excluded from Reports and treated as `unknown` for due dates, never trusted | `audit_report_projection.py`, `audit_inspector_cases.py` | **Temporary.** Retire when every shared summary has been rewritten at the current version. That needs a City-run scan; not yet done |
| Workspace backup version 1 | `app/modules/workspace_backup.js` | Backup files people downloaded before version 2 | People keep backup files indefinitely | `audit_workspace_backup.js` (version 3 refused) | **Decision needed.** Backups are user-held files with no expiry |

## Installation and settings

| Path | Owner | Consumers | Why retained | Protected by | Status and retirement condition |
| --- | --- | --- | --- | --- | --- |
| Install pins without `helperBuild` (R50) | `helper/verified_update.py` | PCs last updated by an R50 launcher | The prior build counter is derived from the helper version, so a rollback is still refused | `audit_r51_updates.py`, `audit_r51_bootstrap.py`, `audit_r53_update_recovery.py` | **Temporary.** Retire when no PC holds an R50-era pin. Signing-era PCs already need a fresh install (VERSION-NOTES.md). Needs City confirmation |
| Retired lookup settings `server` and `database` | `helper/case_lookup.py` (`RETIRED_SETTINGS`) | Shared settings files written for the earlier direct SQL lookup | Accepted and ignored so an existing settings file keeps working | `audit_ssrs_reports.py` | **Temporary.** Retire when the shared settings file has been rewritten without them. Needs City confirmation |
| Retired Workspace view, query and inspector preferences | `app/modules/workflow_preferences.js` | Device preferences saved before Workspace listed every case | Ignored and no longer written; they can never hide a case | `audit_workflow_preferences.js`, `audit_r41_queue.js` | **Temporary.** The read can be removed once a release has rewritten preferences on every PC; reading them is harmless meanwhile |
| Helper names re-exported from `server.py` (`# noqa: F401 - tests and retained references use this name on server`) | `helper/server.py` | Tests, retained references and route mixins that use `server.<name>` | Keeps existing callers working after the server split | [HELPER-FACADE-REVIEW-2026-12-05.md](HELPER-FACADE-REVIEW-2026-12-05.md) | **Decision needed.** Each name can go once no caller uses it; that review lists them |

## Test hooks and retained references

| Path | Owner | Consumers | Why retained | Protected by | Status and retirement condition |
| --- | --- | --- | --- | --- | --- |
| Retained-module parity references (`tests/fixtures/*_reference.txt`) | Each parity suite, for example `audit_record_commit_rules.js` and `audit_shared_records_route_rules.py` | Refactored owners compared with the module they replaced | Proves a split or rewrite kept behavior exactly | The suites themselves | **Decision needed.** Never regenerate one to make a check pass. Retiring one is an owner decision once its owner is stable |
| Retained wording map | `tests/fixtures/retained_wording.py` (`with_current_wording`) | Parity suites whose current wording was deliberately changed | Lets a parity check accept reviewed wording changes and nothing else | `audit_shared_records_route_rules.py`, `audit_pdf_post_rules.py` | **Permanent while** those references exist |
| Split-owner reconstruction | `tests/fixtures/split_owners.cjs` | Frozen-original comparisons and source-reading tests | Rebuilds the former single module from its split siblings | Every suite that requires it | **Permanent while** the frozen originals they compare against are retained |
| Test-build globals and `test_fixtures` | `app/modules/app_core.js` (`if (__TEST_BUILD__)`), `app/modules/test_fixtures.js` | Fixture-build browser and unit suites | Exposes state to tests in the test build only | `tests/fixtures/built_bundle.cjs` (`assertProductionPage` refuses a test build wherever a suite requires the production page, as `audit_r50_session_browser.js` does) | **Permanent.** Never present in production builds |

## Unresolved retirement decisions

1. **Workspace backup version 1.** Keep indefinitely, or set a date after which version-1 files must be restored by
   an administrator?
2. **Earlier summary versions and retired lookup settings.** Both need a City-run check of the production share
   before retirement. The production share is not a test fixture, so this is an owner/City action.
3. **R50 install pins.** Retirement needs City confirmation that no PC still holds one.
4. **Parity references and `server.py` re-exports.** These are maintainability decisions with no correctness
   pressure. Leave them until a change needs to remove one.
