# Generated mutation testing (mutmut)

mutmut changes the helper's business-rule code one small edit at a time (a `<` to `<=`, a `+` to `-`, `and` to `or`,
`True` to `False`, a changed string or default) and runs the unit tests that execute the changed line. A mutant the tests
fail on is **killed**. One they still pass is **survived**: the tests could not tell that rule apart from the real one.
The score is killed / (killed + survived + timed out + suspicious). This is development evidence about the strength of the
Python unit tests. It is not City, native or legal acceptance, and it does not measure the browser modules, which mutmut
cannot mutate; the hand-seeded pilot (`tools/mutation_pilot.py`) still covers selected JavaScript rules.

## Running it

```
pip install --require-hashes -r requirements-dev.txt   # mutmut, pytest and their pinned dependencies
DW_TEST_BUILD=1 python tools/build.py
python tools/run_mutmut.py [--group core] [--changed-from origin/main] [--summary out.md] [--json out.json]
python tools/run_mutmut.py --show cash_validation.x__legacy_entry__mutmut_3   # one mutant's change, from the last run
```

Run it through the runner, not `mutmut run` at the repository root. The helper's modules are flat (tests
`import citation_pricing`), and mutmut 3 names a mutant by its path below `.`, `src/` or `source/`. At the root, a
mutant in `helper/citation_pricing.py` would be named `helper.citation_pricing` and no test would reach it. The runner
stages `build/mutmut/` (ignored by Git):

- `src/` is the helper as a City PC installs it, from the runtime manifest's deploy list and the vendored packages, so
  each mutant is named by its flat module;
- links to the repository inputs the tests read (tests, tools, policy, app, docs, the original helper sources that
  some suites read as text, and `build/generated` and `build/dist` from the test build);
- a `pyproject.toml` translated from repository paths to `src/`.

The import path for the run contains the mutated `src/` and never the original `helper/`. mutmut's own clean run of
the selected tests must pass first; when it does not, the runner reports no score and fails (`did not complete a
trustworthy run`). The original files are never edited.

## Groups and the pull-request check

`[tool.mutmut]` in `pyproject.toml` holds mutmut's settings (`mutate_only_covered_lines = true`) and the groups. Each
group names its modules, the suites that exercise them, a minimum score and whether it blocks.

| Group | Minimum | Blocking | Modules |
| --- | ---: | --- | --- |
| `core` | 80% | Yes | `citation_pricing`, `pricing_amounts`, `pricing_validation`, `cash_validation` (pricing, penalties, deposits); `snow_rules`, `admin_rules`, `citation_disposition` (legal-hold, administrative and closure rules); `issuance_validation`, `visit_validation`, `publication_validation`, `history_validation`, `correction_history` (issued-record validation) |
| `workflow` | 70% | No (report-only at first) | `inspector_cases`, `workflow_helper`, `reporting_index`, `projection_rows`, `projection_values`, `case_projection`, `special_documents` |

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

`.github/workflows/mutation-testing.yml` runs for a pull request that changes a grouped module, one of the groups'
suites, `pyproject.toml`, the runner or the workflow. It installs the frozen dependencies, makes a test build and runs
`tools/run_mutmut.py --changed-from <base>`:

- a changed grouped module is mutated;
- a changed suite selects every module of each group that lists it, because weakening a test changes no module;
- a changed `pyproject.toml` or runner selects every group;
- anything else reports "nothing to mutate".

The job fails when a blocking group's changed modules score below its minimum, or when the run is not trustworthy. The
Markdown summary, with the table and every mutant not killed, is the job summary on the pull request; the JSON report is
a retained artifact. The job is read-only (`contents: read`) and does not comment on the pull request.
`tests/unit/audit_run_mutmut.py` keeps the workflow's trigger paths equal to the configured groups.

When a mutant survives, add a test that fails on it, or record it below as equivalent. Do not lower a minimum, drop a
module or narrow a group's tests to pass the check.

## December 6, 2026 audit

Starting main: `aa1f5a4`. mutmut 3.10.0, pytest 9.2.0, Python 3.14.10, synthetic data only.

### Three critical modules, before and after

The first run selected the Python suites that exercise pricing and closure (16 suites). The new suites
`audit_deposit_amount_rules.py` and `audit_citation_disposition_rules.py` were added for the second.

| Module | Mutants | Before | After |
| --- | ---: | ---: | ---: |
| `pricing_amounts.py` | 313 | 91.4% (27 survived) | 98.4% (5) |
| `cash_validation.py` | 508 | 90.9% (46) | 97.2% (14) |
| `citation_disposition.py` | 405 | 71.5% (115) | 100% (0) |
| All three | 1,226 | 84.6% (188) | 98.5% (19) |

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

| Mutants | Why they are equivalent |
| --- | --- |
| `cash_validation`: default `authoringVersion` 0 changed to 1 (5) | Every threshold is 5, 6 or 8; 0 and 1 are both below all of them |
| `cash_validation`: recital default `""` changed to `"XXXX"` or `None` (5) | Read only after the recital is known to contain "1st", or the default contains no `$`, "1st" or "2nd" |
| `cash_validation`: `allowZeroBaseDeposits` default `False` changed to `None` (2) | `not None` equals `not False` |
| `cash_validation`: fallback tier default (2) | Fallback entries are built with tiers |
| `pricing_amounts`: `float("inf")` changed to `float("INF")` (1) | The same value |
| `pricing_amounts`: the `"mandatory"` spelling (2) | A mandatory entry has no measurements and no measured kind, so it reaches `None` either way |
| `pricing_amounts`: `policy()` delegate arguments (2) | `citation_pricing.policy()` takes no arguments |

### Full baseline

FULL_BASELINE

## Limits

- Only Python helper modules are mutated. The browser's deadline, grace and mailing rules (`app/modules/*.js`) are
  outside mutmut's reach.
- `mutate_only_covered_lines` leaves out lines no selected suite executes; they are counted as "not covered" and not
  scored, so a score says nothing about code without tests.
- Suites that need a browser or a corpus written by a JavaScript suite (`audit_properties_helper.py`), and the two
  performance suites, are not selected.
- `audit_calculation_phases.py` and `audit_index_validation_phases.py` are not selected. They copy the live functions of
  `citation_pricing` and `reporting_index` into a traced namespace and compare the order of their internal calls with a
  frozen reference; mutmut's trampolines replace those calls, so their clean run fails once those modules are mutated.
  Both still run in every gate.
- Suites that start the helper's HTTP server inside the test process, or read its module state, are not selected
  (17 suites, among them `audit_helper.py`, `audit_critical_decisions.py`, `audit_inspector_cases.py` and
  `audit_case_containment.py`). mutmut runs every selected suite in one pytest process, where they read server state,
  such as `server.PORT`, that other suites leave changed; the gate runs each suite in its own process. They exercise
  rules through `server.py`, which is not mutated; the store-level suites exercise the same rules directly. Leaving them
  out can only lower a score. With them left out, the selected suites pass together in one process.
- A score is the strength of the selected suites against these mutation operators; it does not prove the rules correct.
