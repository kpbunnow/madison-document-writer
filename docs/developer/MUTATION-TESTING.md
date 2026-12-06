# Generated mutation testing (mutmut)

mutmut changes the helper's business-rule code one small edit at a time (a `<` to `<=`, a `+` to `-`, `and` to `or`,
`True` to `False`, a changed string or default) and runs the unit tests that execute the changed line. A mutant the tests
fail on is **killed**. One they still pass is **survived**: the tests could not tell that rule apart from the real one.
The score is killed / (killed + survived + timed out + suspicious), per module. This is development evidence about the strength of the
Python unit tests. It is not City, native or legal acceptance, and it does not measure the browser modules, which mutmut
cannot mutate; the hand-seeded pilot (`tools/mutation_pilot.py`) still covers selected JavaScript rules.

## Running it

```
pip install --require-hashes -r requirements-dev.txt   # mutmut, pytest and their pinned dependencies
DW_TEST_BUILD=1 python tools/build.py
python tools/run_mutmut.py [--group core] [--module snow_rules] [--changed-from origin/main] [--time-budget 150] [--summary build/mutmut-summary.md] [--json build/mutmut-report.json]
python tools/run_mutmut.py --list-modules --changed-from origin/main    # the selection, as JSON
python tools/run_mutmut.py --combine reports/ --expect '["snow_rules"]'  # merge per-module JSON reports and decide
python tools/run_mutmut.py --show cash_validation.x__legacy_entry__mutmut_3   # one mutant's change, from the last run
```

Actual mutmut execution requires POSIX/Linux (including WSL); native Windows execution is refused before spawning.
Pure configuration/receipt checks remain separate from engine execution. The process-group timeout regression runs
on POSIX; this is not native Windows acceptance.

Run it through the runner, not `mutmut run` at the repository root. The helper's modules are flat (tests
`import citation_pricing`), and mutmut 3 names a mutant by its path below `.`, `src/` or `source/`. At the root, a
mutant in `helper/citation_pricing.py` would be named `helper.citation_pricing` and no test would reach it. The runner
stages `build/mutmut/` (ignored by Git):

- `src/` is the helper as a City PC installs it, from the runtime manifest's deploy list and the vendored packages, so
  each mutant is named by its flat module;
- links to the repository inputs the tests read (tests, tools, policy, app, docs, the original helper sources that
  some suites read as text, and `build/generated` and `build/dist` from the test build);
- a `pyproject.toml` translated from repository paths to `src/`.

The import path for the run contains the mutated `src/` and never the original `helper/`. The staged run also loads a
small pytest plugin (`guard/mutmut_guard.py`) that fails the session when any helper module was imported from anywhere
but the mutated `src/`; a suite that put another copy of the helper on the import path would otherwise make every later
import run unmutated code, so its mutants could not be killed and its lines would drop out of the covered set. mutmut's
own clean run of the selected tests must pass first; when it does not, the runner reports no score and fails (`did not
complete a trustworthy run`). The original files are never edited.

## Groups and analysis cadence

`[tool.mutmut]` in `pyproject.toml` holds mutmut's settings (`mutate_only_covered_lines = true`) and the groups. Each
group names its modules, the suites that exercise them, a minimum score and whether it blocks. Each module is scored
on its own.

A blocking module fails below the group minimum. A core module measured below 80% has a recorded floor
(`[tool.mutmut.groups.core.floors]`) at its measured score: a change may not lower it, and the module needs that floor
until its tests reach 80%. Then the floor is removed and the module needs 80%. A floor may only rise or be removed; it is
never lowered to pass the check, and the configuration refuses a floor at or above the minimum.

| Group      |                                    Minimum | Blocking                  | Modules                                                                                                                                                                                                                                                                                                                                                       |
| ---------- | -----------------------------------------: | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core`     | 80%, or the module's floor while below 80% | Yes                       | `citation_pricing`, `pricing_amounts`, `pricing_validation`, `cash_validation` (pricing, penalties, deposits); `snow_rules`, `admin_rules`, `citation_disposition` (legal-hold, administrative and closure rules); `issuance_validation`, `visit_validation`, `publication_validation`, `history_validation`, `correction_history` (issued-record validation) |
| `workflow` |                                        70% | No (report-only at first) | `inspector_cases`, `workflow_helper`, `reporting_index`, `projection_rows`, `projection_values`, `case_projection`, `special_documents`                                                                                                                                                                                                                       |

Not mutated:

- HTTP routing and request handling: `server.py`, `handler_*.py`.
- Storage, locking and file I/O: `store_files.py`, `plain_files.py`, and `case_store.py`. mutmut selects whole files,
  and `case_store.py` mixes storage with the rule calls it delegates to the validators above, which are grouped.
- Installation and launch: `launch.py`, `desktop_launch.py`, `install_*.py`, `verified_update.py`, `prepare_deployment.py`.
- External adapters: `case_lookup.py`, `ssrs_reports.py`, `trusted_connections.py`, `pdf_filing.py`, `address_parser.py`.
- Logging and shape checks: `helper_logging.py`, `case_shape.py`, `special_fields.py`, `json_numbers.py`.
- Integrity hashing (`case_integrity.py`, `integrity_verification.py`): covered by the hand-seeded pilot and the
  integrity property suites, where a generated mutant of a hash input mostly yields noise.
- The policy compiler, `tools/` and `helper/vendor/`.

`.github/workflows/mutation-testing.yml` runs weekly (Monday 06:31 UTC, subject to GitHub scheduling delays)
and on demand through Actions → Mutation testing → Run workflow. It does **not** run on pull-request pushes.
The scheduled run selects every module in both groups; manual runs default to the same complete catalog and may
select `core`, `workflow`, or one module. Select the branch to analyze in GitHub's Run workflow interface. Each job
checks out the same resolved `github.sha`; a manual result verifies only that commit and selected scope.

1. **Select modules** validates the chosen group/module through the existing runner. Scheduled runs select all19.
2. **Mutate** runs once per selected module, in parallel (`fail-fast: false`). Each job installs frozen dependencies,
   makes a test build and runs `--module <name> --time-budget 150` within the unchanged 180-minute job limit.
3. **Mutation score** combines the source/run-bound reports and makes the decision. It runs after module failures
   and fails on missing, duplicated, inconsistent or mismatched reports. Original exact-count thresholds and floors
   remain unchanged. Scheduled and manual runs of different scope have separate concurrency groups.

Core failures remain failures of the mutation analysis. Report-only modules remain labeled below-minimum or
incomplete when applicable; a successful workflow does not mean every module met a numeric target. Artifacts and
summaries retain every not-killed mutant and the actual scope. No result is reused as approval for another source.

The tradeoff is explicit: newly surviving generated mutants can be discovered after an ordinary PR merges. A failed
weekly Core analysis needs prompt triage and a focused correction, not a lowered floor. Run focused mutation analysis
on the exact candidate before merging changes to a critical rule, its detection assertions, or mutation scoring/
evidence policy when mutation detection is part of that change's acceptance. Targeted ordinary tests and the full
exact-head GitHub gate, PR format, CodeQL and applicable Windows checks still apply to every development PR.
Do not make the scheduled-only **Mutation score** context a required PR check.

The fast runner, receipt, public-boundary and workflow regressions remain in the Full gate on every PR. They test
selection, exact thresholds, refusal and evidence binding without launching the expensive mutation engine. The
cadence regression executes manual selection, including invalid and shell-like inputs. This changes when the deep
analysis runs, not its catalog, thresholds or test content.

For local focused analysis, `--changed-from` still selects a changed module, every affected group's modules when its
tests change, or the whole catalog when a runner/workflow/configuration/frozen/build input changes. Unknown or
out-of-group manual modules are refused. Changing a test can weaken detection without changing production source,
so local changed-input selection remains conservative.

When a mutant survives, add a test that fails on it, or record it below as equivalent. Do not lower a minimum or a
floor, drop a module or narrow a group's tests to pass the check.

## December 6, 2026 audit

Starting main: `aa1f5a4`. mutmut 3.10.0, pytest 9.2.0, Python 3.14.10, synthetic data only.

### Three critical modules, before and after

The first run selected the Python suites that exercise pricing and closure (16 suites). The new suites
`audit_deposit_amount_rules.py` and `audit_citation_disposition_rules.py` were added for the second.

| Module                    | Mutants |              Before |      After |
| ------------------------- | ------: | ------------------: | ---------: |
| `pricing_amounts.py`      |     313 | 91.4% (27 survived) |  98.4% (5) |
| `cash_validation.py`      |     508 |          90.9% (46) | 97.2% (14) |
| `citation_disposition.py` |     405 |         71.5% (115) |   100% (0) |
| All three                 |   1,226 |         84.6% (188) | 98.5% (19) |

Weak assertions the survivors showed:

- **Arithmetic hidden by the current rates.** The pricing suites compare whole schedules with the City's rates. At a 26%
  penalty every product is even, so rounding `+ 50` to `+ 51` is invisible. At a 1% jail rate `base * 1` equals
  `base / 1`, and the jail minimum hides most jail arithmetic. Sign changes in the total survived because no case pinned
  each line of the total. The new tests use synthetic rates (penalty 1%, jail 2% with a 3-cent minimum) at half-cent
  boundaries, check every line and the total, check that a pricing date uses the dated fee table, and pin the current
  rates at a jail rounding edge (base 1,000.49 vs 1,000.50).
- **Boundaries never reached.** In the real schedule the band after an inclusive maximum begins where that band ends, so
  `minExclusive` never decides a result; no measurement in the schedule lacks a minimum; and no tree-alternative entry
  lists a field after the diameter. A `>` to `>=` change, a default minimum of 1 or a `continue` to `break` all survived.
  The new tests use synthetic bands, fields and building thresholds at each edge.
- **Court costs at the $15 floor.** No case used exactly $15.00 or $14.99.
- **Legacy and missing fields.** Records without an authoring version, a policy without the zero-base setting, a legacy
  entry without a recital, a section with one priced subsection, two subsections or an unpriced one, the fallback by
  section and by chapter, the 12-month ladder's chapter 22 and the third-or-later tier label were all untested.
- **Citation-only closure, one fact at a time.** The store suites publish valid records end to end, so a closure that
  ignored the draft, void or superseded flag, a done or withdrawn item, a reinspection link, a missing group notice or
  citation, or an item with a deadline still passed. No test compared the refusal wording exactly, so changed messages
  survived. The new suite changes one fact per case and compares each message in full.

The 19 that still survive are equivalent mutants; no input can tell them apart from the original:

| Mutants                                                                          | Why they are equivalent                                                                               |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `cash_validation`: default `authoringVersion` 0 changed to 1 (5)                 | Every threshold is 5, 6 or 8; 0 and 1 are both below all of them                                      |
| `cash_validation`: recital default `""` changed to `"XXXX"` or `None` (5)        | Read only after the recital is known to contain "1st", or the default contains no `$`, "1st" or "2nd" |
| `cash_validation`: `allowZeroBaseDeposits` default `False` changed to `None` (2) | `not None` equals `not False`                                                                         |
| `cash_validation`: fallback tier default (2)                                     | Fallback entries are built with tiers                                                                 |
| `pricing_amounts`: `float("inf")` changed to `float("INF")` (1)                  | The same value                                                                                        |
| `pricing_amounts`: the `"mandatory"` spelling (2)                                | A mandatory entry has no measurements and no measured kind, so it reaches `None` either way           |
| `pricing_amounts`: `policy()` delegate arguments (2)                             | `citation_pricing.policy()` takes no arguments                                                        |

### Full baseline

Every grouped module on `aa1f5a4` plus this change, run locally in three serial batches on 4 CPUs (`--module` and
`--group`), combined with `--combine`. The guard plugin passed in each batch. Core took 39 and 19 minutes; the workflow
batch reached the 2-hour local limit with the three projection modules partly tested.

| Module                   | Group    | Killed | Survived | Timed out |  Score | Result                       |
| ------------------------ | -------- | -----: | -------: | --------: | -----: | ---------------------------- |
| `citation_disposition`   | core     |    405 |        0 |         0 | 100.0% | pass                         |
| `pricing_amounts`        | core     |    308 |        5 |         0 |  98.4% | pass                         |
| `cash_validation`        | core     |    494 |       14 |         0 |  97.2% | pass                         |
| `issuance_validation`    | core     |    316 |       18 |         0 |  94.6% | pass                         |
| `visit_validation`       | core     |    557 |       90 |         0 |  86.1% | pass                         |
| `pricing_validation`     | core     |    609 |      135 |         0 |  81.9% | pass                         |
| `publication_validation` | core     |    734 |      174 |         0 |  80.8% | pass                         |
| `citation_pricing`       | core     |    808 |      229 |         0 |  77.9% | floor 77.9%                  |
| `history_validation`     | core     |    663 |      204 |         0 |  76.5% | floor 76.5%                  |
| `snow_rules`             | core     |    568 |      202 |         0 |  73.8% | floor 73.8%                  |
| `correction_history`     | core     |    261 |      139 |         0 |  65.2% | floor 65.2%                  |
| `admin_rules`            | core     |    197 |      181 |         0 |  52.1% | floor 52.1%                  |
| `special_documents`      | workflow |    764 |      190 |         0 |  80.1% | pass                         |
| `reporting_index`        | workflow |    223 |       64 |         0 |  77.7% | pass                         |
| `inspector_cases`        | workflow |    137 |       63 |         0 |  68.5% | below 70% (report only)      |
| `workflow_helper`        | workflow |    109 |       60 |         0 |  64.5% | below 70% (report only)      |
| `projection_rows`        | workflow |    399 |       66 |         0 |  85.8% | partial: 465 of 2,477 tested |
| `case_projection`        | workflow |    249 |       62 |         0 |  80.1% | partial: 311 of 1,879 tested |
| `projection_values`      | workflow |     13 |       29 |         2 |  29.5% | partial: 44 of 172 tested    |

Core: 5,920 of 7,311 mutants killed (81.0%). Workflow: 1,894 of the 2,430 tested (77.9%). One `inspector_cases` and one
`reporting_index` mutant had no covering test.

Five core modules are below 80% and carry floors at their measured score. They are follow-up work, in this order of
gap: `admin_rules` (the override and letter rules are tested only through one end-to-end suite), `correction_history`,
`snow_rules`, `history_validation` and `citation_pricing`. Their surviving mutants are in the JSON report of a local run
(`build/mutmut-report/`); none has been classified as equivalent yet. A partial projection score is a sample of the
mutants mutmut tried first, not a measurement of the module.

## Limits

- Only Python helper modules are mutated. The browser's deadline, grace and mailing rules (`app/modules/*.js`) are
  outside mutmut's reach.
- `mutate_only_covered_lines` leaves out lines no selected suite executes; they are counted as "not covered" and not
  scored, so a score says nothing about code without tests.
- Suites that need a browser or a corpus written by a JavaScript suite (`audit_properties_helper.py`), and the two
  performance suites, are not selected.
- `audit_recovery_drill.py` is not selected. It imports `tools/recovery_drill.py`, which puts the repository's
  `helper/` first on the import path while pytest collects; every helper module imported after that ran unmutated.
  Before it was removed, `admin_rules` (imported lazily) had no covered line and no mutant. The guard plugin now fails
  any run where this happens. The suite still runs in every gate.
- The three projection modules cannot be finished within a CI job: each surviving mutant reruns the corpus comparisons
  (about 85 seconds of tests), and they have about 4,500 mutants together. They are report-only and run under the time
  budget, so their pull-request results are partial.
- `audit_calculation_phases.py` and `audit_index_validation_phases.py` are not selected. They copy the live functions of
  `citation_pricing` and `reporting_index` into a traced namespace and compare the order of their internal calls with a
  frozen reference; mutmut's trampolines replace those calls, so their clean run fails once those modules are mutated.
  Both still run in every gate.
- Suites that start the helper's HTTP server inside the test process, or read its module state, are not selected
  (17 suites, among them `audit_helper.py`, `audit_critical_decisions.py`, `audit_inspector_cases.py` and
  `audit_case_containment.py`). mutmut runs every selected suite in one pytest process, where they read server state,
  such as `server.PORT`, that other suites leave changed; the gate runs each suite in its own process. They exercise
  rules through `server.py`, which is not mutated; the store-level suites exercise the same rules directly. Leaving them
  out changes the set of covered lines and tested mutants; it can raise or lower the measured score. With them left out, the selected suites pass together in one process.
- A score is the strength of the selected suites against these mutation operators; it does not prove the rules correct.

## Receipt and threshold review

Thresholds and recorded floors compare exact integer counts to the configured decimal percentage. Rounding is only
for display: 79.96% does not meet 80%, even when the table displays 80.0%. No floor or minimum is lowered.

Shards carry their exact source commit/clean state, maintained-input/configuration digests, pinned toolchain and
workflow run/attempt. Each run verifies its source again after testing. Combining requires matching source, run and
base scope, rejects duplicate modules, validates survivor/count consistency, and recomputes every policy field and
verdict with the current configuration. A failed rerun invalidates its earlier output before work starts. Generated
reports belong under build/ or outside maintained source; a combined output cannot be inside its own receipt folder.
Old receipts without this envelope are historical evidence and cannot approve a new combined run. The two-hour
Workspace/Reports/helper soak remains separate source-bound evidence, not a generated-mutation or release gate.

The initial baseline table above used display-rounded percentages for acceptance. The corrected gate uses raw
counts; in particular 568/770 is below the configured 73.8% snow floor and 663/867 is below the 76.5% history floor.
Those original numbers remain dated evidence. Added public seasonal-content and history explanation boundary tests
strengthen detection; no threshold is lowered and no equivalent mutant is silently excluded. Policy, fixture and
vendored/frozen-tool changes also select the complete catalog because they can change what the selected tests detect.
The receipt binds generated/runtime inputs and the actual staged deployment bytes, not only maintained files. The
combining job rebuilds the expected inputs with frozen dependencies before validating receipts.
