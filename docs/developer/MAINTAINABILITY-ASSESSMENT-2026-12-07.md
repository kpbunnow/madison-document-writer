# Maintainability assessment, December 7, 2026

Assessed source: main `2af8aff2430edb9a9a9ac1a449d2c1ba334eb320` (tree `5056d851fec07dc8054d3e4763802c4504f95f9e`), clean.
Identity at this source: R87, helper 2026.11.30.88, authoring version 16, case schema 5. Rubric: the unchanged
twenty-criterion rubric of [MAINTAINABILITY-FINAL-2026-11-15.md](MAINTAINABILITY-FINAL-2026-11-15.md) (five
dimensions, four criteria each, 1–5 points). A score of 90 or more was not a target of this work.

**Score: 89/100** (November 15: 90/100). Dimensions: Modularity 17, Reusability 17, Analysability 19,
Modifiability 18, Testability 18. Lowest criterion 4/5.

The code measurements improved, but two pieces of evidence the November score relied on no longer hold:

- One coverage target is now missed: JavaScript runtime statements, 84.4% against 85%.
- Generated mutation testing shows survivors the hand-seeded pilot did not: five Core modules are below the 80% minimum, `admin_rules` lowest at 52.1%.

## Measurements

All four tools ran serially on the clean source above. Output was written outside the checkout, and each run
recorded its source hash. The tools are diagnostic: never gate, release or acceptance evidence.

Toolchain: Node 24.22.3, Python 3.14.10, ESLint 10.16.0, TypeScript 7.0.2, Ruff 0.17.6, and Radon 6.0.1 in the
hash-pinned analysis environment.

### Coverage (`measure_coverage.py`, 526 suites, 18 browser-class run serially, none failing under instrumentation)

Statements and branches are reported separately, as raw numerators and denominators.

| Group | Files (unexecuted) | Statements | Target | Branches | Target |
| --- | ---: | ---: | ---: | ---: | ---: |
| JavaScript runtime | 236 (2) | 13,821 / 16,366 = 84.45% | 85% **missed** (91 statements short) | 9,521 / 11,088 = 85.87% | 75% met |
| JavaScript high-risk | 16 (0) | 1,386 / 1,483 = 93.46% | 90% met | 828 / 915 = 90.49% | 85% met |
| Python runtime | 62 (0) | 6,860 / 7,357 = 93.24% | 85% met | 2,343 / 2,642 = 88.68% | 75% met |
| Python developer | 40 (2) | 3,346 / 4,058 = 82.45% | 80% met | 1,038 / 1,334 = 77.81% | 70% met |
| Python high-risk | 50 (0) | 6,087 / 6,531 = 93.20% | 90% met | 2,113 / 2,382 = 88.71% | 85% met |

The unexecuted JavaScript files are the two page entry points, `app_entry.js` (2 statements) and
`reports_entry.js` (1). The unexecuted Python files are `check_format.py` and `sync_version.py`. Code running inside
Chromium and developer JavaScript in `tools/*.cjs` are not measured. The largest uncovered JavaScript files are
mostly exercised through the browser suites, where coverage is not collected:

- `reports_core.js`: 72 of 203 statements covered;
- `document_pagination.js`: 183 of 303;
- `catalog_events.js`: 148 of 245.

The groups changed since November 15, both by file splits and by redefinition:

- JavaScript runtime grew from 167 to 236 files, and JavaScript high-risk from 15 to 16.
- Python runtime grew from 38 to 62 files, and Python developer from 33 to 40.
- Python high-risk grew from 24 to 50 files, including older files newly classified as high-risk, such as
  `helper_session`, `desktop_launch` and `launch`.

Group rates are therefore only roughly comparable with November.

### Mutation

| Kind | Scope | Result |
| --- | --- | --- |
| Hand-seeded (`mutation_pilot.py`, `tools/mutation-pilot.json`), source `2af8aff` | 101 critical regressions chosen by reviewers | 101 killed, 0 survived, 0 timeouts, 0 baseline failures |
| Generated, local full baseline ([MUTATION-TESTING.md](MUTATION-TESTING.md)), source `aa1f5a4` | Every grouped module; workflow batch stopped at the 2-hour local limit | Core 5,920 of 7,311 killed (81.0%); workflow 1,894 of 2,430 tested (77.9%), projection modules only partly tested. Five Core modules below the 80% minimum run on floors at their measured score |
| Generated, first GitHub run (mutmut 3.10.0, run 47702160520), source `01df5f3` | `admin_rules` only | 197 of 378 killed (52.1%); 181 survived. Passed only against its recorded floor of 52.1%, not the Core minimum of 80% |

The kinds are not comparable. Hand-seeded mutants test what reviewers chose to protect. Generated mutants sample
every operator. Their survivors are not yet triaged for equivalent mutants, so the survival rates are upper bounds on
missing tests. `helper/admin_rules.py` is unchanged between `01df5f3` and `2af8aff`. The first weekly program-wide
GitHub run was due on December 7; reviewing it is a separate workstream.

### Structure (`measure_maintainability.py`, `measure_duplication.py`)

| Measure | November 15 (`902be70`) | December 7 (`2af8aff`) |
| --- | ---: | ---: |
| JavaScript files / functions measured | 167 / 5,921 | 236 / 6,686 |
| JavaScript functions above complexity 10 / above 20 / max | 131 / 0 / – | 134 / 0 / 19 |
| JavaScript functions over 80 logic lines | 30 | 0 |
| Import cycles | 0 | 0 |
| Cross-area references / directional pairs (method changed, see note) | 669 / 52 | 394 / 45 |
| Type-checked JavaScript (in-scope files, excluding declarations) | 11 files, 460 lines (1.47%) | 38 files, 3,310 lines (9.53%) |
| Python functions above 10 (Radon CLI series) / max | 136 / 32 | 128 / 21 |
| Python runtime above 10 / max | 106 / 25 | 85 / 16 |
| Python files with code-only MI zero | 5 | 3 (`case_projection`, `case_store`, `server`) |
| Ruff C901 exceptions | 3 | 0 |
| Exact lexical clone candidates | 1 | 1 |
| Whole-app evaluator test files | 62 | 62 |

November figures come from [MAINTAINABILITY-FINAL-2026-11-15.md](MAINTAINABILITY-FINAL-2026-11-15.md); the Python runtime row and the evaluator count come from the `902be70` table in [MAINTAINABILITY-ASSESSMENT.md](MAINTAINABILITY-ASSESSMENT.md).

**Note on cross-area references.** On November 30, `tools/service_areas.cjs` changed from counting every reference to counting distinct services per area pair, and area modules now import `app_base.js` directly, so `-> base` pairs are no longer counted. The drop from 52 to 45 pairs is exactly those seven pairs. The two figures are not a like-for-like improvement.

## Scores

| Dimension | Criterion | Nov 15 | Dec 7 | Evidence and deduction |
| --- | --- | ---: | ---: | --- |
| Modularity | Import boundaries and cycle control | 5 | 5 | Zero cycles. Acyclic imports are not behavioral independence |
| | Feature ownership and cohesion | 4 | 4 | Code-only MI zero fell from 5 files to 3; store, server and projection owners remain broad |
| | State encapsulation | 4 | 4 | Remaining area and root reads now go through the existing state boundaries; shared mutable workspace and imperative coordinators remain |
| | Behavioral decoupling | 4 | 4 | The reference counting method changed (see note), so no improvement is credited; whole-workflow independence not shown |
| Reusability | Shared calculations and presentation helpers | 5 | 5 | Pure owners keep independent consumers and parity tests |
| | Explicit consumer contracts | 4 | 4 | Checked JavaScript 1.47% → 9.53%; most coordinators and Python boundaries outside the three-module strict cohort remain unchecked |
| | Cross-runtime policy maintenance | 4 | 4 | Parity inventory retained; mirrors still need coordinated changes |
| | Composable component and harness reuse | 4 | 4 | Actual-owner fixtures retained; broad import and integration fixtures remain |
| Analysability | Navigation and developer documentation | 5 | 5 | Process text consolidated into one standard; moved-file map; history separated |
| | Static analysis and debt inventory | 5 | 5 | Fresh source-bound metrics, three MI variants and clone scan; debt listed by function |
| | Failure diagnostics and reproducibility | 5 | 5 | Source-bound diagnostics refuse drifted or incomplete evidence |
| | Measured change impact | 5 | **4** | One of ten coverage targets now missed (JavaScript runtime statements, 91 short). Generated mutation shows five Core modules below 80%, `admin_rules` at 52.1%. The November evidence cited all thresholds passing and limited the 5 to the hand-seeded pilot |
| Modifiability | Controlled changes and regression protection | 5 | 5 | Exact-head gate, protected merges; Windows recovery now always reports |
| | Local control-flow simplicity | 4 | 4 | Long functions 30 → 0; Python max 32 → 21; JavaScript above 10 still 134 and Python 128 |
| | Change locality and static type assurance | 4 | 4 | 9.53% checked is a real gain but not broad assurance |
| | Compatibility and independently versioned contracts | 5 | 5 | Independently versioned formats, frozen references and historical renderers unchanged |
| Testability | Behavioral and differential test strength | 4 | 4 | 101 hand-seeded mutants killed. Generated survivors in five Core modules confirm the 4 is not a 5 |
| | Unit isolation and accessible seams | 4 | 4 | 62 whole-app evaluator files remain integration-class |
| | Reproducible verification and evidence | 5 | 5 | Frozen installs; every measurement names its source and tool versions (the generated mutation results are on earlier sources) |
| | Failure, interruption and recovery tests | 5 | 5 | Recovery drill, interruption suites and the new earlier-launch-secret refusal tests |

**Review clarification (December 7).** The assessed source already strictly checks `json_numbers.py`,
`runtime_paths.py` and `helper_session.py` under `tools/mypy.ini`, as documented in [TYPE-CHECKING.md](TYPE-CHECKING.md).
The earlier claim that all Python boundaries were unchecked was incorrect. This editorial correction does not
change the recorded measurements, criterion scores or 89/100 total, and is not a new independent assessment.

## Independent review

AI review (Claude, a separate read-only agent), not human review. It confirmed the arithmetic, the dimension sums,
the total and the one deduction, and found no score inflated or too harsh. Its corrections are applied here:

- the cross-area method change;
- the type-checked file count (38 in scope, not 44);
- the redefined coverage groups;
- the omitted local generated baseline and the `admin_rules` floor;
- wording on equivalent mutants, state boundaries and identities.

## Limits

- Measurements cover synthetic Linux runs. Browser-executed code, native Windows, City hardware, SMB, Outlook,
  printing and accessibility acceptance are not measured.
- Generated mutation evidence is a local baseline and one GitHub module run, both on earlier sources, with survivors not yet triaged.
- November 15 and December 7 coverage groups differ in membership; compare with care.
- This assessment is not release approval. No release is assigned, packaged or deployed.
