# Maintainability assessment, December 7, 2026

Assessed source: main `2af8aff2430edb9a9a9ac1a449d2c1ba334eb320` (tree `5056d851fec07dc8054d3e4763802c4504f95f9e`), clean.
Identity unchanged: R87, helper 2026.11.30.88, authoring version 16, case schema 5. Rubric: the unchanged
twenty-criterion rubric of [MAINTAINABILITY-FINAL-2026-11-15.md](MAINTAINABILITY-FINAL-2026-11-15.md) (five
dimensions, four criteria each, 1–5 points). A score of 90 or more was not a target of this work.

**Score: 89/100** (November 15: 90/100). Dimensions: Modularity 17, Reusability 17, Analysability 19,
Modifiability 18, Testability 18. Lowest criterion 4/5.

The code measurements improved, but two pieces of evidence the November score relied on no longer hold:

- One coverage target is now missed: JavaScript runtime statements, 84.4% against 85%.
- The first generated mutation run left many survivors in one Core module.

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
DOM event owners exercised mainly in the browser suites:

- `reports_core.js`: 72 of 203 statements covered;
- `document_pagination.js`: 183 of 303;
- `catalog_events.js`: 148 of 245.

The groups changed since November 15: JavaScript runtime grew from 167 to 236 files after the file splits, and
Python runtime from 38 to 62.

### Mutation

| Kind | Scope | Result |
| --- | --- | --- |
| Hand-seeded (`mutation_pilot.py`, `tools/mutation-pilot.json`) | 101 critical regressions chosen by reviewers | 101 killed, 0 survived, 0 timeouts, 0 baseline failures |
| Generated (mutmut 3.10.0, GitHub run 47702160520) | `admin_rules` only, source `01df5f3`, manually dispatched | 197 of 378 killed (52.1%); 181 survived |

The two are not comparable. Hand-seeded mutants test what reviewers chose to protect. Generated mutants sample every
operator and show that many changes to `admin_rules` would pass the tests. No weekly program-wide generated run has
happened yet; reviewing the first one is a separate workstream.

### Structure (`measure_maintainability.py`, `measure_duplication.py`)

| Measure | November 15 (`902be70`) | December 7 (`2af8aff`) |
| --- | ---: | ---: |
| JavaScript files / functions measured | 167 / 5,921 | 236 / 6,686 |
| JavaScript functions above complexity 10 / above 20 / max | 131 / 0 / – | 134 / 0 / 19 |
| JavaScript functions over 80 logic lines | 30 | 0 |
| Import cycles | 0 | 0 |
| Cross-area references / directional pairs | 669 / 52 | 394 / 45 |
| Type-checked JavaScript | 11 files, 460 lines (1.47%) | 44 files, 3,310 lines (9.53%) |
| Python functions above 10 (Radon CLI series) / max | 136 / 32 | 128 / 21 |
| Python runtime above 10 / max | 106 / 25 | 85 / 16 |
| Python files with code-only MI zero | 5 | 3 (`case_projection`, `case_store`, `server`) |
| Ruff C901 exceptions | 3 | 0 |
| Exact lexical clone candidates | 1 | 1 |
| Whole-app evaluator test files | 62 | 62 |

## Scores

| Dimension | Criterion | Nov 15 | Dec 7 | Evidence and deduction |
| --- | --- | ---: | ---: | --- |
| Modularity | Import boundaries and cycle control | 5 | 5 | Zero cycles. Acyclic imports are not behavioral independence |
| | Feature ownership and cohesion | 4 | 4 | Code-only MI zero fell from 5 files to 3; store, server and projection owners remain broad |
| | State encapsulation | 4 | 4 | Workspace store narrowed into owned slices; shared mutable workspace and imperative coordinators remain |
| | Behavioral decoupling | 4 | 4 | Cross-area references 669 → 394, pairs 52 → 45; whole-workflow independence not shown |
| Reusability | Shared calculations and presentation helpers | 5 | 5 | Pure owners keep independent consumers and parity tests |
| | Explicit consumer contracts | 4 | 4 | Checked JavaScript 1.47% → 9.53%; most coordinators and all Python boundaries unchecked |
| | Cross-runtime policy maintenance | 4 | 4 | Parity inventory retained; mirrors still need coordinated changes |
| | Composable component and harness reuse | 4 | 4 | Actual-owner fixtures retained; broad import and integration fixtures remain |
| Analysability | Navigation and developer documentation | 5 | 5 | Process text consolidated into one standard; moved-file map; history separated |
| | Static analysis and debt inventory | 5 | 5 | Fresh source-bound metrics, three MI variants and clone scan; debt listed by function |
| | Failure diagnostics and reproducibility | 5 | 5 | Source-bound diagnostics refuse drifted or incomplete evidence |
| | Measured change impact | 5 | **4** | One of ten coverage targets now missed (JavaScript runtime statements, 91 short). Generated mutation shows 47.9% survivors in `admin_rules`; the November maximum rested on all thresholds passing and only hand-seeded mutants |
| Modifiability | Controlled changes and regression protection | 5 | 5 | Exact-head gate, protected merges; Windows recovery now always reports |
| | Local control-flow simplicity | 4 | 4 | Long functions 30 → 0; Python max 32 → 21; JavaScript above 10 still 134 and Python 128 |
| | Change locality and static type assurance | 4 | 4 | 9.53% checked is a real gain but not broad assurance |
| | Compatibility and independently versioned contracts | 5 | 5 | Identities, formats, frozen references and historical renderers unchanged |
| Testability | Behavioral and differential test strength | 4 | 4 | 101 hand-seeded mutants killed. Generated `admin_rules` survivors confirm the 4 is not a 5 |
| | Unit isolation and accessible seams | 4 | 4 | 62 whole-app evaluator files remain integration-class |
| | Reproducible verification and evidence | 5 | 5 | Frozen installs; every measurement bound to source and tool versions |
| | Failure, interruption and recovery tests | 5 | 5 | Recovery drill, interruption suites and the new earlier-launch-secret refusal tests |

## Independent review

AI review (Claude, a separate read-only agent), not human review: see the PR for this document. The reviewer
checked the arithmetic, the comparison with the November 15 figures and whether each score follows the unchanged
rubric. Its findings and the changes made in response are recorded in that PR.

## Limits

- Measurements cover synthetic Linux runs. Browser-executed code, native Windows, City hardware, SMB, Outlook,
  printing and accessibility acceptance are not measured.
- Generated mutation evidence covers one module from one manual run on an earlier source.
- November 15 and December 7 file groups differ after file splits; compare rates, not raw counts.
- This assessment is not release approval. No release is assigned, packaged or deployed.
