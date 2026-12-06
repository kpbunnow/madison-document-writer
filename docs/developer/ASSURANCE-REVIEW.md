# Current assurance review

Owner-directed review of remaining-improvements items 1–4, then development of 6–9. **Item 5 is on hold:** no new
native Windows/SMB interruption exercise is authorized by this task. Existing mandatory Windows CI remains required.
No release, deployment or certification is authorized or implied.

## Reviewed baseline and PRs

Baseline main: `8b73ed6258768d7d6cf078ec5ae81319e17f13de` (December 5, 2026). The existing checkout was clean.
GitHub confirms that the exact heads of #652, #653, #654, #655 and #656 were merged with passing Full gate,
CodeQL, Windows recovery and PR format checks. Their scopes correspond to backlog items 1, 2, 3 (including the
follow-on restore correction) and 4. Dated reports retain their original source/counts; fast evidence never approves
merging. Current measurements and the new assessment must name their own source and denominators.

## Confirmed corrections

1. **Damaged draft restore can still apply partial state.** The #655 preflight accepts non-list integrity records,
   null integrity entries, and null violation items. Integrity restore or prohibited-citation cleanup then throws after
   earlier context/case/history changes. The integrity owner now exposes a restore-envelope preflight, called before context replacement; the draft
   shape owner checks optional draft item containers/entries. This preflight does not verify cryptographic trust or reject a structurally usable
   record merely for a failed chain: the existing integrity owner still owns that decision. Damaged stored data stays
   available for recovery. Four additional damaged-bundle variants assert no state/reference/storage changes and no
   integrity/project/render/toast calls; the real producer and legacy/absent-part scenarios remain.
2. **Malformed lock owner metadata escapes cleanup.** The extracted `_remove_owned` calls `.get` on any decoded
   JSON. Valid JSON arrays, null, numbers and strings raise `AttributeError`. Cleanup now removes by recorded owner
   only for a JSON object. Malformed/unknown ownership stays untouched for administrator recovery. The new regression
   exercises six damaged/foreign forms; existing post-write gate, identity cleanup and failed-write scenarios remain.
   This inherited gap is not evidence that extraction changed the protocol.
3. **Two writable state views are typed read-only.** The #654 recovery accessor correction did not cover the import
   and catalog views introduced in #650. A valid numeric lookup serial and text catalog error are rejected with
   TS2540. Apply the same explicit writable `Pick<WriterStore, ...>` boundary and add valid setter calls to the
   existing positive composition probe. Existing wrong-type probes still must fail at their own caller.

The new failure scenarios were reproduced before each correction. Targeted strict contracts, draft-restore,
import/catalog live-state, helper shared-rule and complexity checks pass after correction. Full GitHub verification
remains mandatory on the submitted exact head; its actual result belongs to the PR.

## Continued work

- Item 6: scoped threat model, control-to-test map and adversarial HTTP/file boundary tests.
- Item 7: source-bound serial long-session and large-workspace diagnostics with explicit duration/resource evidence.
- Item 8: isolated recovery drill and dependency/SBOM/provenance review, with recovery and advisory limits reported.
- Item 9: current measurements and the unchanged twenty-criterion rubric, with independent-review status explicit.

These are engineering checks using synthetic data. They do not establish City/native/staff/legal acceptance, a
whole-program security certificate, or protection against a malicious account already able to rewrite protected data.


## Item 8 follow-up review

The owner implemented item 8 in #658. Review retained the isolated recovery drill, all sixteen helper assertions,
all seven device-form scenarios, frozen identities and hashes, and the deterministic 201-component inventory.
The review found diagnostic evidence gaps and corrected them in the same PR:

- SBOM checks previously accepted altered component versions/hashes, duplicate references and omitted Chromium.
  They now compare every current component and metadata field, retaining the existing missing-input diagnostics.
  Missing/invalid npm registry digests stop generation rather than yielding an unhashed package component.
- The browser wrapper previously trusted a passed flag and exit code without checking the full scenario set or
  source/runtime identity. The caller now removes prior results before starting, supplies a fresh invocation ID,
  and requires that ID, the exact source digest/commit/clean status, page hashes, format/version, browser version,
  portable mode and all seven distinct passing scenarios. Existing child-side invalidation is retained.
- The complete drill records its source and input digest, checks them again after the workload, and atomically
  writes an incomplete result before work starts. Interruption cannot leave a prior passed report as the current run.

`audit_assurance_evidence.py` exercises tampered/missing/duplicate inventory values, invalid registry hashes,
zero-exit without fresh output, wrong run/source/runtime/mode/version/scenario metadata and interruption after a
prior passing report. The existing SBOM and recovery drill assertions remain unchanged. Item 5 stays on hold;
mandatory Windows CI and the explicitly portable device-form harness do not close that hold.

Independent review additionally reproduced valid JavaScript imports missed by the regex reachability scan (a leading
comment, same-line statement and a dynamic template literal). `tools/browser_imports.cjs` now uses the existing pinned
Acorn parser without evaluating inspected code. It scans modules and JavaScript assets, includes static re-exports,
literal dynamic imports and require calls, ignores import-like strings/comments, and reports unresolved dynamic
references instead of treating them as inventoried. The old public API and assertions remain; new syntax cases cover
this independent finding. This is a static import inventory, not proof of all possible runtime code execution.


## Independent residual-restore corrections and item 6

Independent source-bound probes reproduced further partial in-memory restores using string citation/deposit maps,
non-scalar item/history keys or timestamps, and unpaired Unicode in retained integrity values. The follow-up
preflight now checks those consumed values and canonical serializability before context/history changes. Legacy
classification runs inside the integrity verifier's existing refusal boundary, so a canonical but malformed schema
produces an invalid/read-only verdict rather than an uncaught conversion error. Failed cryptographic chains remain
restorable read-only; ordinary legacy Unicode and absent parts keep their prior behavior. The expanded existing
suite checks 52 cases, including the real integrity owner, without changing its prior assertions or frozen peers.

[THREAT-MODEL.md](THREAT-MODEL.md) maps actual controls to tests and distinguishes the independently reproduced
request-layer peer gap from a native exploit claim. The new six-test HTTP/file/log suite passes. A post-crash
replacement of the HTTP origin remains an explicit architecture/deployment risk; a rushed proof preflight is not
reported as full closure. Item 5 stays on hold. Independent AI review is separate from human/City acceptance.
