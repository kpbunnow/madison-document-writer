# R88 release review

Release 2026-12-07 R88, helper 2026.12.07.89 (build 89), authoring 16; case schema 5, summary 6 and workspace backup 2 unchanged. R88 follows R87 (2026-11-30, helper build 88). This review is release evidence, not City acceptance.

## Contents since R87

PRs #621 to #673. CHANGELOG.md lists the user-visible changes.

- **Save, recovery and helper hardening** (#642, #644, #645, #647, #649, #655, #657, #659, #664, #669): refusal of case files the browser cannot open, torn-receipt naming, stuck-lock logging and temporary-file sweeping, a launcher that opens Writer only for a helper proving this user's session, a new bootstrap secret for each launch, damaged-draft refusal before restore, and a readable retry message when the helper's answer cannot be read.
- **Support** (#670, #672): copied diagnostics gain bounded work counts from a fixed allowlist; free-form checks are excluded and sizes are labelled accurately.
- **Maintainability** (#621–#641, #650, #653, #654, #656): the helper server, the largest browser files and the most complex functions are split into focused owners, and more modules are type-checked strictly. Behavior is unchanged; retained comparison tests confirm it.
- **Verification and records** (#643, #652, #658, #660–#663, #665–#668, #671): pinned security controls and limits, risk-weighted coverage, mutation testing of helper business rules, the recovery drill and SBOM, CI scheduling, repository settings, and the robustness, operating-limit and compatibility records.
- **Dependencies** (#646, #648, #651, #673): development-only ESLint advisories, the npm and Python development groups, and paginated Dependabot alert reads. Nothing deployed changes; the helper runtime lock and its vendored wheels are unchanged.

## Review before packaging

- **Runtime modules:**
  - Fourteen helper modules are new since R87, all from the server and complexity splits: `catalog_reviews.py`, `correction_history.py`, `draft_backups.py`, `handler_posts.py`, `handler_reads.py`, `integrity_anchors.py`, `integrity_publication.py`, `pdf_filing.py`, `pricing_amounts.py`, `pricing_validation.py`, `projection_replay.py`, `projection_rows.py`, `reporting_index.py` and `special_fields.py`.
  - Each is declared in `tools/runtime-manifest.template.json` and in the source inventory.
  - No helper module was renamed or removed. The R65 failure mode (a module missing from the runtime manifest) does not apply.
  - The new browser modules are bundled into the built pages and are not separate installed files.
- **Stored formats:** no change. The helper's new refusal of case files the browser cannot open applies to writes; existing records are read as before.
- **Launcher and session:** the launcher's helper proof (#645) and the per-launch bootstrap secret (#664) change no installed name and no stored format. A PC on R87 updates through the existing release gate.
- **Policy data:** only `policy/compiler.py` was restructured (#641), and the compiled policy is unchanged. `tools/policy-compatibility.json` advances only the release and helper identity.
- **Approved print:** unchanged; the frozen print references pass in the gate.
- **Result:** no defect was found.

## Identity and publication

- `version.json`, `package.json` and `package-lock.json` carry the R88 identity. `tools/version_schema.py` validates it: matching dates and helperBuild 89.
- **Policy compatibility:** the recorded identity is updated to R88. Authoring, case schema, summary and backup formats are unchanged.
- **Publication baseline:** R88 is packaged against the retained R87 deployment manifest with `--published-manifest`.

## Rollback

A PC on R88 cannot be rolled back, because downgrade protection pins build 89. Install R88 on every PC that shares the case folder and restart Document Writer once. A PC left on R87 is told to restart and cannot save to the shared folder.

## Acceptance

R88 adds S88-1 to S88-3. The three-copy MC-2000 print, external Accela closing, and the existing legal and mandatory-appearance holds stay with City acceptance. All other carried items remain OPEN. Automated verification records technical evidence only.
