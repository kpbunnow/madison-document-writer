# Change locality: the correction carry-forward rule (December 5, 2026)

Item 2 of the December 5 remaining-improvements backlog: narrow cross-area dependencies for one concrete maintenance
change, keeping live state lookup and the original side-effect and failure order. This is diagnostic and maintenance
evidence on synthetic data, not City, native or legal acceptance.

## The maintenance change

A correction may keep an item's issued due date, or a charge's issued court date, even once that date is past; any
other past date is flagged. A typical change to this rule would be "a retained court date must also keep its court
time", or "a correction may no longer retain past dates". Before this change, making it meant editing `app_core.js`, the
1,500-line startup root, because both comparisons were defined there and wired into three areas through `wiring`
groups:

| Consumer                                                                 | Area                  | Decision                                                     |
| ------------------------------------------------------------------------ | --------------------- | ------------------------------------------------------------ |
| `document_readiness_rules.readinessPast`, `readinessFar`                 | Documents and history | a past (or far) due date blocks issue unless retained        |
| `document_readiness_rules.readinessCitBad`, `document_readiness_targets` | Documents and history | a past court date blocks issue unless retained               |
| `citation_workflow_checks.dueDateChecks`                                 | Case work             | due dates under seven days apart are flagged unless retained |
| `editor_events_input.editItemDue`                                        | Event owners          | typing a past due date warns unless retained                 |

## Minimum capabilities

Both comparisons need only the corrected document's source (`writer_queries.correctionSource`, which reads the
workspace when called) and value equality (`record_values.stableJSON`). They need no service owner, no startup
checkpoint and no root state. Nothing about them belongs to Core wiring and startup.

## What changed

- `app/modules/correction_comparison.js` owns both functions, moved without change. It imports only `writer_queries.js`
  and `record_values.js`.
- `documents_area.js`, `casework_area.js` and `events_area.js` import the rule from its owner instead of receiving it
  through `core.wiring`; `app_core.js` no longer defines or wires it and re-exports both names unchanged.
- Every consumer still receives the rule through its `services` field exactly as before, so owner tests can still
  substitute it, and every call happens at the same point in the same order. No consumer was edited.

## Before and after

Measured with `node tools/service_areas.cjs` on `b442c90` (before) and this branch (after).

| Area pair                                       |                Before |                 After |
| ----------------------------------------------- | --------------------: | --------------------: |
| Case work → Core wiring and startup             |                     9 |                     8 |
| Documents and history → Core wiring and startup |                    12 |                    10 |
| Event owners → Core wiring and startup          |                     8 |                     7 |
| **All cross-area dependencies**                 | **398 over 45 pairs** | **394 over 45 pairs** |

`tools/service-areas.json` is lowered to the measured values, so the ratchet keeps them. The four removed references
are real: the three areas no longer need the root to exist to apply this rule, and `audit_correction_comparison.js`
loads the rule and all four consumers with nothing but shared modules and the state store. The reduction was not made
by hiding a read, reclassifying a dependency or adding a registry: the dependency on `correction_comparison.js` is an
ordinary import, visible in the module graph and pinned by the test.

The workflow-locality census (`tools/workflow_locality.cjs`) is unchanged, because none of its configured workflows
uses this rule and the consumers' own service interfaces were deliberately kept.

## Change exercise

`tests/unit/audit_correction_comparison.js` builds the real rule and the real consumers from source with one shared
state store and checks:

1. **One owner.** No other module defines either comparison; each consuming area imports it from the owner; the root
   no longer wires it.
2. **The rule.** Equal issued values are unchanged; a changed value, another item, a missing source or a document
   that is not a correction is not; values compare by value.
3. **Live lookup.** Replacing the workspace arrays (as a restore does) changes the answer; a captured source is never
   used.
4. **Every consumer.** A correction keeping its issued past dates passes readiness, spacing and input; one that
   changes them is flagged by all four decisions.
5. **One-site change.** The suite rebuilds the same consumers with an in-memory edit to the owner only ("a correction
   no longer retains anything"). All four decisions, in three areas, follow it, with no consumer edited.

A broader check: the same one-site edit, applied to the real file and run against all 239 Node suites that mention
corrections or retained values, failed only `audit_corrections.js` (one end-to-end correction suite). Owner suites
substitute the rule through `services`, so before this change the rule's propagation to its consumers had no direct
test. Two catalog mutants (`correction-retained-value`, `correction-retained-court`) now cover the owner, and the
new suite kills both.

## Limits

- One rule, four references. The remaining 394 references include rules of the same shape still in the root
  (`citationPricingDate`, for example, reads only `citation_policy.js` and `inspection_facts.js`) and genuine service
  dependencies; each needs its own change and review.
- Code running inside Chromium is exercised by the existing browser suites, not by this test.
