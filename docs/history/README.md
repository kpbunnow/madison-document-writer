# Development history

Inert reference material retained for provenance. Nothing here is a runtime build input, test input or deployment file, and none of it is an instruction for current work. This directory is retained in source distributions and maintained-source fingerprints; edits require fresh verification. The optional ignored archive/development-history is excluded from both fingerprints and release archives.

| File | What it records |
| --- | --- |
| `R53-INVENTORY.json` | File inventory and SHA-256 values of the R53 source archive imported as the repository baseline |
| `R53-BASELINE.md`, `R53-VERIFICATION.json` | How the R53 baseline was imported and its first verification result: the gate failed on three dark-theme contrast nodes, later fixed in kpbunnow/madison-document-writer#2 |
| `R53-PR-DESCRIPTION.md` | Prepared description for the baseline import pull request, kpbunnow/madison-document-writer#1 |
| `R54 Development Prompt — Align Best Interest and Vacancy Extensions.md` | The R54 development request, implemented and merged in kpbunnow/madison-document-writer#3 |
| `R50`–`R87-REVIEW.md`, `R55-IMPLEMENTATION.md`, `R51-DEPLOY-COMPARISON.json` | Each release's change review; the current release's review stays in `docs/developer/`, and moves here when the next release is assigned |
| `MAINTENANCE-REVIEW-2026-11-05.md`, `PR-480-482-REVIEW.md`, `ROUND-11-FINDINGS-REVIEW.md` | Completed one-off maintenance and findings reviews |
| `RELEASE-IDENTITY-HISTORY.md` | How each assigned release identity from R62 onward was authorized, moved from the development standard |
| `R50`–`R54-PRODUCTION-READINESS.md`, `R51`–`R54-ACCEPTANCE-RECORD.md` | Release-named readiness and acceptance records, superseded by the living `docs/developer/PRODUCTION-READINESS.md` and `ACCEPTANCE-RECORD.md`. Packaging renders those under the current release's names; the R54 copies here are byte-identical to that rendering |
| `R54-runtime-parity.json` | R54's reviewed whole-bundle code hash. Retired: application code is now checked by its rendered output, and the shell by `R51-R50-parity.json` |
| `R51-HISTORY-RESTORE.json` | Source-archive hash and per-file hashes for restoring R39–R48 development history from the retained R49 source ZIP |
| `DOCUMENTATION-RELEASE-NARRATIVE.md` | Text that Consolidation Phase 7 replaced when it rewrote the manual, staff guides and developer guides by feature: release narrative, release-labelled format history and the R62 editions of 01, 03 and 04, verbatim |
| `division-templates/` | The division's original Word letter templates (abatement, No Occupancy, Best Interest and Vacancy Extension), moved byte-for-byte from `tests/fixtures/reference/new-documents/`; filenames and SHA-256 values in its README |
| `restore_history.py` | One-time tool that restores that history into the ignored `archive/development-history` folder; run with the R49 source ZIP path |

R54 screenshots remain alongside its review in r54-images/. CONSOLIDATION-2026-10-21.md is explicitly retrospective, reconstructed from Git and the supplied handoff.

- [Post-consolidation review](POST-CONSOLIDATION-REVIEW.md): baseline findings following PR #42; follow-up implementation is recorded in the current changelog and development standard.

## Moved from docs/developer

These files moved here unchanged on December 6, 2026 ([PR #663](https://github.com/kpbunnow/madison-document-writer/pull/663)). Links inside the repository were rewritten; for an older link, replace `docs/developer/` with `docs/history/`.

| Former path | Current path |
| --- | --- |
| `docs/developer/MAINTENANCE-REVIEW-2026-11-05.md` | [`docs/history/MAINTENANCE-REVIEW-2026-11-05.md`](MAINTENANCE-REVIEW-2026-11-05.md) |
| `docs/developer/PR-480-482-REVIEW.md` | [`docs/history/PR-480-482-REVIEW.md`](PR-480-482-REVIEW.md) |
| `docs/developer/ROUND-11-FINDINGS-REVIEW.md` | [`docs/history/ROUND-11-FINDINGS-REVIEW.md`](ROUND-11-FINDINGS-REVIEW.md) |
| `docs/developer/R59-REVIEW.md` | [`docs/history/R59-REVIEW.md`](R59-REVIEW.md) |
| `docs/developer/R60-REVIEW.md` | [`docs/history/R60-REVIEW.md`](R60-REVIEW.md) |
| `docs/developer/R61-REVIEW.md` | [`docs/history/R61-REVIEW.md`](R61-REVIEW.md) |
| `docs/developer/R62-REVIEW.md` | [`docs/history/R62-REVIEW.md`](R62-REVIEW.md) |
| `docs/developer/R63-REVIEW.md` | [`docs/history/R63-REVIEW.md`](R63-REVIEW.md) |
| `docs/developer/R64-REVIEW.md` | [`docs/history/R64-REVIEW.md`](R64-REVIEW.md) |
| `docs/developer/R65-REVIEW.md` | [`docs/history/R65-REVIEW.md`](R65-REVIEW.md) |
| `docs/developer/R66-REVIEW.md` | [`docs/history/R66-REVIEW.md`](R66-REVIEW.md) |
| `docs/developer/R67-REVIEW.md` | [`docs/history/R67-REVIEW.md`](R67-REVIEW.md) |
| `docs/developer/R68-REVIEW.md` | [`docs/history/R68-REVIEW.md`](R68-REVIEW.md) |
| `docs/developer/R69-REVIEW.md` | [`docs/history/R69-REVIEW.md`](R69-REVIEW.md) |
| `docs/developer/R70-REVIEW.md` | [`docs/history/R70-REVIEW.md`](R70-REVIEW.md) |
| `docs/developer/R71-REVIEW.md` | [`docs/history/R71-REVIEW.md`](R71-REVIEW.md) |
| `docs/developer/R72-REVIEW.md` | [`docs/history/R72-REVIEW.md`](R72-REVIEW.md) |
| `docs/developer/R73-REVIEW.md` | [`docs/history/R73-REVIEW.md`](R73-REVIEW.md) |
| `docs/developer/R74-REVIEW.md` | [`docs/history/R74-REVIEW.md`](R74-REVIEW.md) |
| `docs/developer/R75-REVIEW.md` | [`docs/history/R75-REVIEW.md`](R75-REVIEW.md) |
| `docs/developer/R76-REVIEW.md` | [`docs/history/R76-REVIEW.md`](R76-REVIEW.md) |
| `docs/developer/R77-REVIEW.md` | [`docs/history/R77-REVIEW.md`](R77-REVIEW.md) |
| `docs/developer/R78-REVIEW.md` | [`docs/history/R78-REVIEW.md`](R78-REVIEW.md) |
| `docs/developer/R79-REVIEW.md` | [`docs/history/R79-REVIEW.md`](R79-REVIEW.md) |
| `docs/developer/R80-REVIEW.md` | [`docs/history/R80-REVIEW.md`](R80-REVIEW.md) |
| `docs/developer/R81-REVIEW.md` | [`docs/history/R81-REVIEW.md`](R81-REVIEW.md) |
| `docs/developer/R82-REVIEW.md` | [`docs/history/R82-REVIEW.md`](R82-REVIEW.md) |
| `docs/developer/R83-REVIEW.md` | [`docs/history/R83-REVIEW.md`](R83-REVIEW.md) |
| `docs/developer/R84-REVIEW.md` | [`docs/history/R84-REVIEW.md`](R84-REVIEW.md) |
| `docs/developer/R85-REVIEW.md` | [`docs/history/R85-REVIEW.md`](R85-REVIEW.md) |
| `docs/developer/R86-REVIEW.md` | [`docs/history/R86-REVIEW.md`](R86-REVIEW.md) |
| `docs/developer/R87-REVIEW.md` | [`docs/history/R87-REVIEW.md`](R87-REVIEW.md) |

The module-ownership list from DEVELOPMENT-STANDARD.md moved to the "Module ownership for new work" section of [01-ARCHITECTURE.md](../developer/01-ARCHITECTURE.md). The release-identity narrative moved to [RELEASE-IDENTITY-HISTORY.md](RELEASE-IDENTITY-HISTORY.md).
