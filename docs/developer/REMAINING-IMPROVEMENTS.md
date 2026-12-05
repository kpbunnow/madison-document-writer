# Document Writer: remaining maintainability and assurance improvements

Prepared 5 December 2026. This is a development and analysis backlog, not a release or deployment approval.
Use current GitHub main and its developer instructions when beginning each item. Preserve existing release/helper
identities until the owner assigns a release, and preserve independently versioned formats and issued history.

## Completed in this task

- Dependency PR [#648](https://github.com/kpbunnow/madison-document-writer/pull/648): current main was merged into
  its original branch, frozen dependencies installed and checked, the review template completed, and all required
  exact-head checks passed before its normal merge. ESLint 10.16.0, globals 17.15.0 and Playwright 1.65.2 are pinned.
- Strict JavaScript checking expanded to the import, recovery and catalog state views and the device-database and
  shared-storage interfaces. Existing workspace/editor/startup views remain checked. The database connection is
  correctly declared as a promise. Actual helper-folder, write and peer contracts are checked.
- Strict Python checking introduced for JSON-number handling, runtime paths/process flags and private session/proof
  interfaces. Mypy 1.19.1 and its dependencies are hash-pinned in development requirements. The full gate requires
  this checker, with host/Windows-target and invalid-caller tests. These packages are never deployed.
- Manual contents numbering corrected: the ordered list supplies the chapter number once, while headings and all
  22 navigation targets retain their existing numbers/identities. HTML, Word and PDF were regenerated together.

See [TYPE-CHECKING.md](TYPE-CHECKING.md) for the implemented cohort and its explicit limits. This work expands
typing; it does not claim that the whole application or helper is typed. Passing gates also do not certify City,
native Windows, accessibility or legal acceptance.

## 1. Risk-weighted branch coverage and mutation testing — highest priority

**Purpose:** find important decisions that a passing regression suite could still fail to protect. Recent launcher
proof and malformed-lock defects demonstrate the value of deliberate negative inputs and failure outcomes.

**Scope:** authorization and private-session bootstrap, helper proof/reuse/shutdown, integrity verification, shared
save/merge/idempotent retry, atomic notice/citation publication, citation pricing and legal holds, immutable PDF
filing and recovery/restore. Retain the existing mutation catalog and add meaningful mutants where new decisions
are introduced; do not replace real fault scenarios with mutations that merely mirror the implementation.

**Work:**

1. Run the existing coverage tools against an exact clean source, with unchanged complete denominators and explicit
   boundaries between Node, Python and Chromium execution. Keep actual branch fractions, not rounded percentages.
2. Review uncovered critical branches manually and add behavioral regressions through real callers/consumers.
3. Run the mutation pilot, reporting killed, survived, timed-out and invalid mutants separately. Investigate each
   critical survivor; distinguish an equivalent mutation from a missing assertion with recorded evidence.
4. Repeat changed scenarios and the complete required gate before merging corrective work.

**Deliver:** a source-bound coverage report, critical-decision checklist, mutation results, new regressions and any
focused corrective PRs. A high aggregate percentage must not conceal an untested authorization or publication path.

## 2. Narrow cross-area dependencies and increase change locality

**Purpose:** make a normal feature change easier to reason about and test without constructing the whole Writer.

**Scope:** the service-area factories and remaining high-coupling save, publication, import, recovery and reporting
coordinators. Start with current `tools/service-areas.json`, workflow-locality evidence and actual callers. December
5 measurements before this task recorded 398 cross-area references over 45 directional pairs; rerun the census
before choosing a target, since extraction alone is not proof of decoupling.

**Work:** choose one concrete maintenance change, identify the minimum data/peer capabilities it needs, and reduce
unnecessary dependencies while retaining live state lookup and the original side-effect/failure order. Preserve
the existing independent/retained comparisons and use a small change exercise to prove both consumers still react
correctly to a one-site rule change. Keep integration tests that protect actual cross-feature behavior.

**Deliver:** a before/after dependency and locality receipt, concrete maintenance exercise and focused PR. Do not
hide dependency reads, reclassify them away or introduce a universal registry to reduce the displayed count.

## 3. Continue typed producer/consumer cohorts

**Purpose:** catch wrong values at the interfaces that create and consume them, while keeping runtime validation.

**Next scope:** remaining event/service wiring, Core initialization, additional persistence/recovery producers and
consumers, and Python helper request, publication, storage and reporting interfaces. Prioritize pairs of real
producers/consumers, not isolated declarations. Opaque incoming JSON still needs runtime shape and authority checks.

**Acceptance:** strict checker success and wrong-call/result rejection at actual callers; source implementation
checking; live-replacement/startup-order and runtime parity regressions; fresh measured typing scope with its exact
denominator. Preserve malformed legacy-data and read-only recovery behavior. No `any`, casts, suppression comments,
shadow-only stubs or permissive checker settings to make a module pass. Keep checker dependencies frozen and out
of the deployed program. Expand the Python platform checks alongside any platform-specific interfaces.

## 4. Review remaining low-MI helper facades and control-flow exceptions

**Purpose:** improve actual ownership and clarity where a maintainer still needs too much context.

December 5 measurements before this task flagged `case_store.py`, `server.py` and `case_projection.py` at zero
under code-only Python MI, while the default/comment-inclusive calculation reported no zero-MI files. These are
different measurements. The remaining Ruff C901 exception was `store_files.file_lock` at 11; Radon is a separate
metric and must not be combined with that count.

Inspect current source and callers before proposing more extraction. Preserve the file-lock protocol, public
facade identities and historical reference semantics. Report all MI variants and comparable source/function
cohorts. Give credit to demonstrably simpler decisions and clearer maintenance tasks, not to moving imports,
adding comments or splitting files solely to improve a number.

## 5. Native Windows/SMB concurrency and interruption exercises

**Purpose:** verify real operating-system, permissions and network behavior beyond synthetic Linux tests.

Use isolated synthetic case/PDF/anchor folders with the City's intended ACLs. Test two workstations editing the
same case and different cases; lost responses after committed saves; interrupted PDF publication/outbox transfer;
share disconnect/reconnect; workstation suspension during a write; helper restart; damaged/truncated metadata;
and stale callbacks after the user moves to another case. Include an untrusted local process claiming a different
release and an older legitimate helper without proof support. No private session token may reach an unconfirmed
process. Do not kill or unlock an unrelated operational process during testing.

**Acceptance:** no overwritten issued history/PDF original, duplicate publication or unverified save claim; exact
retry identities; recoverable unfinished work; clear operator/administrator diagnostics. Lock age alone never
proves ownership. Verify actual SMB/reparse/handle behavior and independently protected anchor permissions.

**Deliver:** a repeatable native exercise record with environment, permissions, steps, observed failures, recovery
outcomes and unresolved acceptance items. Existing automated Windows jobs remain required but do not replace this.

## 6. Threat model and negative protocol/security testing

**Purpose:** connect security controls to actual attacker capabilities and unsupported-input behavior.

Map the loopback service, browser profile, per-user session file, shared program/case/PDF folders, administrator
interfaces and protected anchors. Review cross-account local port impersonation, Host/Origin/fetch-site/token
checks, replay and version claims, filename/path containment and link replacement, hostile HTML/resource inputs,
oversized/malformed JSON, logging secrecy and deployment trust. Distinguish cooperative shared-file locking from
protection against a malicious writer with excessive permissions.

Add adversarial tests through actual HTTP/file interfaces where practical. Perform a focused independent review
of the highest-risk trust transitions. Use CodeQL alongside runtime security tests; an unavailable alert source or
neutral/skipped result is not a passing security review. Do not weaken any control to make a scanner pass.

**Deliver:** a scoped threat model, control-to-test map, reproducible findings with severity/impact evidence and
verified corrective PRs. Avoid unsupported SOC 2, ISO, NIST, HITRUST, FedRAMP or PCI certification claims.

## 7. Long-session and large-workspace soak measurements

**Purpose:** detect resource growth and performance deterioration during realistic prolonged use.

Repeat identical open/edit/preview/close, issue/retry, import, workspace and Reports workloads for several hours
using synthetic data at small, typical and large case counts. Track browser memory, event handlers, timers,
object URLs, helper handles/processes, response times, repeated reads/parses/scans and PDF queues. Include failures
and cancellation. Record the exact source, toolchain, data corpus and environment for before/after comparisons.

**Acceptance:** investigate sustained growth and repeated work; retain original output, integrity decisions and
all existing scenarios. Keep measured browser/performance workloads serial. Preserve actual fixture/source
fingerprints and complete results; a faster run with reduced coverage is not full-gate or release evidence.

## 8. Full recovery drills and dependency/provenance review

**Recovery:** perform an isolated end-to-end restore of the program's supported backup/recovery forms and retained
issued artifacts. Verify case/event identities, frozen versions, PDF/source hashes, pending exact retries and
operator instructions. Measure recovery time and the recoverable-data window. Preserve originals and operational
data; never use the production share as a disposable test fixture.

**Dependencies:** maintain an SBOM covering development tools, Python packages, vendored libraries and browser/
runtime prerequisites. Check actual reachable use, advisories, supported versions, hashes and build provenance.
Current public npm/runtime checks and private GitHub alerts have different coverage: report HTTP 403 or missing
credentials explicitly. Use frozen installations and exact-head full checks for dependency PRs. Packaging and
deployment remain separately authorized release work.

## 9. Refresh the formal source-bound assessment

The last independent project-rubric score was 90/100 at its recorded November source. The December 5 provisional
engineering assessment was 91/100. Neither is a mathematical Python MI value or a security/reliability certificate.
After the high-priority verification work, rerun the unchanged twenty criteria with current coverage/mutation,
coupling, complexity, typing and failure evidence. Record the precise source, scope, method and limitations and
obtain an independent handoff/review. Preserve dated assessments and every original denominator.

## Delivery rules for every item

- Read `AGENTS.md` and the current developer guides; verify GitHub main and preserve outside work.
- Use synthetic data and isolated operations. Preserve legal wording/holds, release and independently versioned
  format identities, issued snapshots, receipts and immutable PDF originals.
- Make focused, reviewable commits/PRs. Run meaningful targeted regressions and preserve frozen references.
- Require the complete Full gate, PR format, CodeQL and applicable Windows checks on the exact merged head.
- Report post-merge main status accurately and fix forward on confirmed failures. Keep diagnostic evidence
  distinct from merge, release, City/native/staff/accessibility and legal acceptance.
