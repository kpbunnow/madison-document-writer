# R87 release review

Release 2026-11-30 R87, helper 2026.11.30.88 (build 88), authoring 16; case schema 5, summary 6 and workspace backup 2 unchanged. R87 follows R86 (2026-11-23, helper build 87). This review is release evidence, not City acceptance.

## Contents since R86

PRs #562 to #619. CHANGELOG.md lists the user-visible changes.

- **Order language** (#562, #568): the Weights and Measures checklist under MGO Chapter 22 (23 entries). The owner approved the wording and the 22.21(2) charge basis on 2026-11-27.
- **Code review fixes** (#563, #564, #566, #567, #569, #570, #573–#577, #579, #580, #583–#590, #592, #595–#608, #610, #611, #613): case-insensitive citation-number reuse, the mailing-date due check, Reports counts, damaged-record isolation, delayed-reply continuations, literal identifier keys and recovery durability.
- **Tests and records** (#565, #588, #591, #593, #594, #609, #612, #614): the dependency review, strengthened failure evidence, manual style accumulation and the closed first-pass audit.
- **Maintainability** (#578, #581, #582, #615–#619): function-length and complexity splits, the case_store split, type checking for two more modules and the presentation split of new_documents and reinspection. Behavior is unchanged; retained comparison tests confirm it.

## Review before packaging

- **Runtime modules:**
  - Eight helper modules are new since R86, all from the case_store split (#615): `authoring_validation.py`, `case_shape.py`, `catalog_publication.py`, `history_validation.py`, `shared_citation_history.py`, `special_documents.py`, `store_files.py` and `visit_validation.py`.
  - Each is declared in `tools/runtime-manifest.template.json`, both in the deploy list and in the source map, and in the source inventory.
  - No helper module was renamed or removed. This is the R65 failure mode (a module missing from the runtime manifest), and it does not apply.
  - Two browser modules are new (`special_document_body.js`, `worksheet_html.js`); they are bundled into the built pages and are not separate installed files.
- **Stored formats:**
  - No stored format changes.
  - Citation-number comparison is case-insensitive only for new citations. Replaying issued history keeps the exact comparison records were saved under, and stored numbers are never rewritten.
- **Policy data:** the Weights and Measures mappings add `itemMappings` only. The schedule rows and version ledger are unchanged.
- **Screen styles:** approved print is unchanged.
- **Result:** no defect was found.

## Identity and publication

- `version.json`, `package.json` and `package-lock.json` carry the R87 identity. `tools/version_schema.py` validates it: matching dates and helperBuild 88.
- **Policy compatibility:** `tools/policy-compatibility.json` was reviewed for the identity change. Only the release and helper identity advance. Authoring, case schema, summary and backup formats are unchanged. The recorded identity is updated to R87.
- **Publication baseline:** R87 is packaged against the retained R86 deployment manifest with `--published-manifest`.

## Rollback

A PC on R87 cannot be rolled back, because downgrade protection pins build 88. Install R87 on every PC that shares the case folder and restart Document Writer once. A PC left on R86 is told to restart and cannot save to the shared folder.

## Acceptance

R87 adds S87-1 to S87-4. The Weights and Measures wording is owner-approved; S87-2 records the supervisor's confirmation on the City system. The three-copy MC-2000 print, external Accela closing, and the existing legal and mandatory-appearance holds stay with City acceptance. All other carried items remain OPEN. Automated verification records technical evidence only.
