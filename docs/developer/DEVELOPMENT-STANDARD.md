# Development, pull requests and release standard

This is the current development process. Implemented prompts and release reviews are evidence of earlier decisions, not instructions to repeat those changes. Follow AGENTS.md and the current architecture, domain, pitfalls and testing guides. Preserve all legal holds and owner decisions.

## Focused changes and naming

Use `develop/<issue>-<short-slug>` when an issue exists, or `develop/<short-slug>` for owner-requested maintenance without one. Start from current main. Use `<type>(<area>): <concrete change>` for PR titles; types are `feat`, `fix`, `refactor`, `docs`, `test`, `chore`. Example: `fix(storage): preserve drafts during startup`. Use `release: YYYY-MM-DD Rnn` only for owner-assigned release preparation. The repository PR template and PR format workflow enforce the title and review sections.

Keep one focused concern per review PR; related corrections from one approved maintenance review may use separately reviewable commits. Approved, related review PRs may be assembled on an `integration/<short-slug>` branch and delivered through one integration PR under INTEGRATION-BATCHES.md. Explain the final behavior and risk, not the conversational history. Link the issue or owner-requested review and use the template's scope/rule ownership, version decision, verification and readiness sections.

New source files use descriptive snake_case; JavaScript functions use camelCase, Python functions use snake_case, and immutable constants use UPPER_SNAKE_CASE. New tests use feature names. Retain the test index and former-name map for historical suites.

Use release-neutral filenames and titles for active modules and living guides. `version.json` owns the assigned release and independently versioned format identities; derive current product labels through the existing build and synchronization steps. Keep release-specific names on dated reviews and completed development prompts, and preserve historical regression names, frozen references and compatibility cutoffs. Completed prompts retain their historical banners and existing paths for incoming links; their instructions do not authorize current work.

## Stable names and rule ownership

These names serve distinct roles and stay stable:

| Role                    | Name                                                                               |
| ----------------------- | ---------------------------------------------------------------------------------- |
| Product                 | Madison Building Inspection Document Writer                                        |
| Repository              | kpbunnow/madison-document-writer                                                   |
| Private npm package     | madison-building-inspection-document-writer                                        |
| Desktop shortcut        | Document Writer.lnk                                                                |
| Internal referral types | `referral` = Referral for Prosecution; `referralUpdate` = Update for Case Referral |

Persisted document/report IDs, JSON keys, event names, operational folders and installed filenames are compatibility contracts. Do not rename them for appearance. Compliance history does not itself make a case referred. Compare frontend/helper rule mirrors with contract tests, including every shareable report ID.

Module ownership for new work is in [01-ARCHITECTURE.md](01-ARCHITECTURE.md#module-ownership-for-new-work). Follow it when adding or moving code.

## Verification and merge review

Before submitting a development PR, run targeted local checks appropriate to the change: formatting and documentation/workflow checks for guidance changes; relevant regression, build, static, boundary or browser checks for application changes. Record the exact commands and outcomes, including failed, skipped and unrun checks. A local full `python3 tools/verify_release.py` run is optional, including for the baseline; use it when diagnosis or the change warrants it.

GitHub's required checks (Full gate, PR format, Windows recovery and CodeQL) must pass on the final current head of the PR being merged into main. For an approved integration batch, this is the combined integration PR; constituent review PRs retain targeted checks and review records, without repeated full-gate runs after each main advance. Review fixes require affected local checks and fresh GitHub verification for the new head. Fast runs are iteration only and never replace the required GitHub gate or release evidence. Keep Chromium/performance work serial and retain every historical assertion and frozen reference. Report actual suite/screen/print counts only from completed runs. Release packaging still requires current passing full-gate evidence for the exact source and runtime.

Record the reviewed SHA, actual outcomes, targeted before/after regression, toolchain/browser and evidence link in the PR. The gate records source commit/clean state when Git exists, a verified-input digest and actual toolchain versions. Extracted source ZIPs can still verify without Git, using content fingerprints; do not invent a source commit for them.

CI checks the PR head, installs frozen dependencies and the pinned Playwright browser, runs the full gate and retains evidence even on failure. The metadata workflow treats titles/body as environment data, not executable shell text. No production credentials are needed for synthetic verification. A passing gate is not proof of absence of every bug, native acceptance or deployment approval. Guarded merge automation is allowed only within explicit owner authorization and must enforce all merge conditions; it cannot supply approval or bypass repository protection.

## Merge policy and approved integration batches

Use [the integration-batch procedure](INTEGRATION-BATCHES.md) to deliver approved, related review PRs together. Keep individual review diffs and targeted checks. Run the complete GitHub gate on the combined integration head after including current main; do not merge every constituent separately or repeatedly re-run its full gate as main advances. Unrelated or independently risky changes stay separate. A direct single-PR merge remains available.

1. Never push directly to main. Deliver changes through a development or integration PR.
2. Before merging into main, require **Full gate**, **PR format**, **Windows recovery** and **CodeQL** to pass on that PR's exact current head, require current main to be an ancestor of that head, and resolve review conversations. Any code change, conflict resolution or new main integration requires affected local checks and a new full gate on the changed head.
3. Require explicit owner authorization for the delivered scope. A standing authorization may cover a specified PR range and routine fixes within that scope; preparing a review stack or receiving green checks does not itself authorize merging. Guarded automation may execute an authorized merge with an exact-head guard. Never use an admin bypass, direct main push or an unattended merge that omits these conditions.
4. For a batch, record the included PRs, approved head SHAs, dependency closure, baseline main SHA, integration head and gate evidence. Review the complete main-to-batch diff, including integration fixes. Verify the approved source heads remain ancestors of the integration head; do not include unapproved predecessor changes hidden in a stacked branch.
5. After the integration merge, verify the recorded member heads are contained in main. Link and close unchanged constituent PRs as integrated through the batch if GitHub leaves them open; do not merge them again or claim their old checks verified the new main. Keep any member with new, undelivered commits open.
6. The automatic Full gate on the resulting main commit may continue asynchronously. Report its link and pending status without claiming it passed. Investigate failures when reported and fix forward through a new PR; do not rewrite main or use an unverified main run as release evidence.
7. Do not force-push to or delete main. Emergency changes still use a PR and the full gate. Release assignment, packaging, deployment and City/native acceptance require their existing separate authorization.

The repository is public on purpose (owner confirmation, December 6, 2026). Classic branch protection on main was read back through the GitHub API on December 7, 2026, after the owner applied the approved changes. It requires a pull request (no approving reviews), the **Full gate**, **PR format** and **Windows recovery** checks from GitHub Actions and **CodeQL** from GitHub Advanced Security on an up-to-date branch, and resolved conversations; it applies to administrators and blocks force pushes and deletion. Linear history and signed commits are not required, and there are no rulesets. Only merge commits are allowed, which the integration-batch ancestry checks need. Secret-scanning push protection is on. Other sessions may lack permission to read these settings: then report that limitation, do not infer protection is absent, and never bypass protection to deliver development work. Read back any settings change through an account with the appropriate access. The **Windows recovery** workflow reports one non-matrix **Windows recovery** result on every pull request: it passes when the Windows job passed, or when no Windows-relevant file changed and the job was deliberately skipped (`tools/windows_recovery_scope.py`), and fails otherwise. That result is a required check. Never require the scheduled **Mutation score** check or the matrix job's own name, which a skipped job never reports. Current settings, their history and the credential model are in [REPOSITORY-SETTINGS.md](REPOSITORY-SETTINGS.md).

Where server configuration is accessible, require PRs, resolved conversations, **Full gate**, **PR format**, **Windows recovery** and **CodeQL** and an up-to-date merge candidate; prevent force pushes and deletion. Verify enforcement by reading it back. Server approval requirements remain in force alongside the owner's authorization policy.

## Current delivery priorities

1. Keep ordinary development feedback bounded: targeted checks while editing, then the complete exact-head GitHub gate. Run generated mutation analysis weekly/on demand under [MUTATION-TESTING.md](MUTATION-TESTING.md), retaining its catalog and exact-count policy. Never label old or partial analysis as current approval.
2. Backlog items6 and7 have implementation/evidence in [ASSURANCE-REVIEW.md](ASSURANCE-REVIEW.md); close demonstrated gaps rather than repeat completed protocol reviews or long soaks without a relevant source change. Item9 is a source-bound assessment, not another refactor prerequisite. Preserve dated measurements and disclose below-target or unmeasured coverage.
3. Native City, printing and Outlook acceptance remain separately recorded work. Item5's new native Windows/SMB interruption exercises remain on owner hold. Existing Windows CI continues; synthetic checks do not close native acceptance.
4. New verification machinery must address a concrete failure and state its runtime/maintenance cost. Consolidate duplicate guidance incrementally without changing legal/history/security rules or repeatedly rewriting completed reports.

## Independent version identities

version.json is authoritative. `tools/version_schema.py` validates actual dates, canonical labels, matching release/helper dates, a positive helper build and positive format versions before build/synchronization. npm identities must still agree.

| Field                                       | Rule                                                                               |
| ------------------------------------------- | ---------------------------------------------------------------------------------- |
| release                                     | `YYYY-MM-DD Rnn`, actual date and positive assigned release number                 |
| helperVersion                               | `YYYY.MM.DD.<helperBuild>`                                                         |
| helperBuild                                 | Independent positive integer, advanced for changed published deployment bytes      |
| authoringVersion                            | New authored format only; preserve historical renderer cutoffs and issued versions |
| caseSchema / summaryVersion / backupVersion | Change only their own compatibility contract with reader/migration/parity tests    |

R88 with helper build 89 is the current assigned release. Earlier identities and how each was authorized are in [docs/history/RELEASE-IDENTITY-HISTORY.md](../history/RELEASE-IDENTITY-HISTORY.md). New ordinary documents use authoring 16; scoped orders retain 13. Constants such as historical authoring 12/13/14/15/16 are capabilities, not values to globally replace during a release bump. The independently pinned per-family test expectations remain separate from application implementation.

## Publication and package structure

Keep the existing stem `Madison-Building-Inspection-YYYY-MM-DD-Rnn` and distinct `-deploy.zip`, `-source.zip`, `-evidence.zip` and complete `.zip` packages. Keep installed filenames stable. Adopt case-sensitive `rNN` tags for future assigned releases at the approved source commit; preserve historical tags.

For publication, the release owner supplies the deployment `runtime-manifest.json` retained from the **last approved published release**, not the local verified-install.json pin:

```sh
python3 tools/package_release.py --output <new-output-folder> --published-manifest <last-approved-deploy/runtime-manifest.json>
```

The packager refuses changed content or protocol metadata under the same identity, release-number reuse, helper-build reuse and calendar rollback. An identical manifest is an allowed exact reinstall. New published content requires a new authorized release number and helper build. The baseline is supplied by the release owner; this is a publication policy check, not new cryptographic authentication.

Only a genuinely first program publication may use `--first-publication`, an explicit owner declaration that no preceding publication exists. It does **not** mean a first installation on a new PC or a missing baseline. This program already has earlier releases; obtain the retained approved manifest for its next publication. Never fabricate a baseline or use the first-publication declaration to bypass an upgrade.

Retained historical baselines can keep their original calendar labels and derive a legacy counter from helperVersion; newly assigned candidates must follow the current strict identity rules.

Keep the publication input and output outside maintained source. Record release identity, source commit/content digest, clean-source state, actual toolchain, manifest/artifact hashes and evidence. In a Git checkout packaging refuses known uncommitted source. Offline extracted source retains its content evidence and can verify without .git. The existing installer verification and unsigned manifest/NTFS trust model are unchanged.

For an assigned release, edit version.json, run tools/sync_version.py, update the manual source’s current Release/Helper/date line, keep living guide titles release-neutral, and create the assigned `Rnn-REVIEW.md`. Move the previous release's review to docs/history/ and update links to it. Keep historical labels and renderer cutoffs unchanged. Update living acceptance/readiness records in place and let the build render their package copies. Regenerate all manual editions together if manual source/style or release identity changes. Publish the deploy ZIP hash separately and retain the prior complete release for deliberate rollback. Do not reuse a published identity for different bytes.

## Acceptance and completion

R60, R61, R62 and consolidation phases 1–7 are implemented. Their original prompts are kept in place for provenance and incoming links. Older format acceptance stays version-specific: authoring-15 Best Interest retains its safety confirmation; authoring-16 does not. Preserve accepted S56B and other recorded decisions; unresolved City/native/staff/legal/seasonal checks remain open until their owners record actual evidence. Merge approval does not authorize rollout.
