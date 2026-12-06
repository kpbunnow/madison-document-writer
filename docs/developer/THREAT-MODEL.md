# Document Writer threat model and verification boundaries

This is an engineering threat model for the current offline Writer, Reports and loopback helper. The source-bound
review and corrections are recorded in [ASSURANCE-REVIEW.md](ASSURANCE-REVIEW.md); PR checks and dated measurements
identify the actual tested source. This document is not a penetration-test certificate or an organizational control
assessment. Item 5 (new native Windows/SMB interruption and concurrency exercises) is **on hold** by owner direction.
Existing required Windows CI remains required; it does not establish City acceptance.

## Assets, actors and trust

Protect unfinished notes/imports/walkthroughs, issued case/event identities, frozen document versions and PDF originals,
private session/bootstrap material, shared-save receipts, administrator recovery and deployment trust. Incorrect
publication or an apparently successful unconfirmed save matters as much as disclosure.

The authorized inspector/browser/helper acts with the inspector's Windows account and share permissions. A remote
website is untrusted, as are received report/parcel data, imported files and malformed retained browser data. Other
local accounts/processes and a writer able to change shared files are distinct actors. A malicious process already
running as the inspector can read that account's browser profile and secrets: this program is not an isolation
boundary against compromise of its own account. IT-controlled deployment and append-only anchor permissions are
external trust roots; neither an ordinary hash nor a cooperative lock replaces them.

## Controls and actual tests

| Boundary / threat | Current owner and control | Verification | Practical limit |
| --- | --- | --- | --- |
| Launcher hands a secret to a process claiming the installed helper identity | `desktop_launch.py`, `helper_session.py`: fresh challenge/purpose-bound HMAC proof before the launch handoff; private per-user session checks | `audit_desktop_launch.py`, `audit_critical_decisions.py` session/proof cases | Key-possession check, not a peer-bound channel; does not authenticate every later request or replacement origin |
| Foreign website attempts helper reads/writes | `server.local_page_refusal`, read/write guards and constant-time token checks; no wildcard CORS permission; writes require JSON | `audit_helper_shared_rules.py`, `audit_security_boundaries.py`, `audit_r50_session.py`, `audit_pinned_controls.py` | Host/Origin/fetch-site are browser defenses, not authentication against a local client able to forge headers |
| Oversized, malformed, nonfinite or wrong-shaped requests reach file operations | Per-route size limits, `request_json`, helper record/business validation | Actual HTTP size/malformed-body tests in `audit_security_boundaries.py`; `audit_critical_decisions.py`, retained helper suites | Limits constrain a request; no claim of resistance to unlimited local resource exhaustion |
| Filename traversal or a linked case target escapes the case folder | `store_files`, `plain_files`, route/file validation and safe stored names | Actual traversal/link target refusal in `audit_security_boundaries.py`; existing helper and pinned-control suites | Native reparse/SMB behavior and the City's ACLs require the held native exercise |
| Concurrent/uncertain saves overwrite work or steal locks | `case_store`, expected revisions, operation identities, owned lock metadata and retry receipts | `audit_case_save_phases.py`, `audit_helper_shared_rules.py`, recovery drill exact-retry cases | Cooperative locking is not protection against an account able to rewrite all protected roots; age is not ownership |
| Modified issued history or stale summaries are accepted as authoritative | `case_integrity`, frontend integrity owner, verified case reads; Reporting Index remains a cache | `audit_integrity_verification_phases.py`, `audit_record_integrity_rules.js`, `audit_report_facts.js`, recovery drill | Legacy history is hashed as found; an externally protected current anchor is needed to detect a whole-folder rollback |
| Partial/malformed local restoration replaces unrelated work | Draft shape preflight and integrity envelope/canonical checks before context changes; integrity failure remains read-only | `audit_draft_restore_checks.js`, `audit_case_recovery_integrity.js`, `audit_recovery_proof_durability.js`, retained owner parity | These checks cover consumed shapes and known coercions, not a new transaction guarantee for arbitrary peer/I/O failures |
| Invalid publication, deposits or legal holds are bypassed | Helper publication/history/pricing owners, atomic related issuance, frontend/helper rule parity | `audit_critical_decisions.py`, `audit_publication_owner.py`, `audit_publication_rules.py`, retained pricing and historical-print suites | Legal wording approval, physical mailing and City workflow acceptance remain separate |
| A re-render or retry replaces an issued PDF original | `artifact_store`, `pdf_filing`, operation/source/version binding and retained original receipts | `audit_artifact_operation_rules.py`, `audit_pdf_artifacts.js`, recovery drill receipt/hash/retry checks | The drill uses a synthetic renderer; native printing/Outlook and backup-product behavior are not inferred |
| Hostile document HTML or resources become executable code or unintended reads | Approved rendering/template owners and helper resource restrictions | `audit_r50_renderer.py`, retained document-rendering, browser and PDF suites | This is not a claim that arbitrary HTML is a supported input or that every browser/plugin is assessed |
| Diagnostics disclose case or secret text | `helper_logging` records allowed operation/status/error classes; HTTP URLs are not request-logged | Actual structured-log payload assertion in `audit_security_boundaries.py` | Operator-visible authorized error messages and diagnostic exports still require sensible handling |
| Dependency/evidence drift is reported as a clean review | Frozen installs, exact source/runtime gate evidence, SBOM current-value/import checks and fresh recovery results | `audit_sbom.py`, `audit_assurance_evidence.py`, existing gate/source/manifest suites and CodeQL | A static inventory is not arbitrary runtime reachability analysis; unavailable advisory access is not a clean result |

## Qualified open finding: replacement of an abandoned loopback origin

The initial launcher proof and live exclusive port binding are useful controls. An already-open page's
`helper_transport.authFetch`, however, sends its in-memory token and request body to the HTTP origin without a fresh
proof tied to that request's peer. If the legitimate helper crashes and another local process can claim that same
endpoint, a later save could send its token and private body to the replacement listener. The independent probe
reproduces the request-layer behavior with a replacement fetch callback; it is **not** a cross-account/native
exploit demonstration. Local port takeover after a crash is the explicit threat assumption.

A replacement-served page at the same origin also has browser-origin storage implications: changing only a request
header does not protect previously stored IndexedDB/localStorage from code served under that origin. A separate
per-request HMAC preflight would narrow one window but would not eliminate proof-to-request races or authenticate a
replacement-served page. Do not describe it as full closure.

Strong closure requires a reviewed origin/transport design: for example, authenticated HTTPS with a City-approved
certificate/private-key lifecycle, or a trusted local application origin and peer-bound communication channel.
Either option must address profile/storage migration, old-helper refusal, crash/restart/reconnect, certificate or
peer identity renewal and failure behavior. It must keep secrets and case bodies off unconfirmed connections.
Do not introduce custom cryptography, silently downgrade to raw HTTP, invent production keys or change release trust
to clear this finding. City/native verification and deployment choices remain pending while item 5 is held.

## Other retained limits and acceptance work

- Restoring both the case folder and its independently protected anchor to an older backup can erase evidence of
  later work. The item 8 drill demonstrates this limitation. IT must protect/retain the external trust history and
  follow incident recovery procedures; a new program hash cannot repair a rolled-back trust root.
- Private Dependabot access in this review environment returned HTTP 403. The owner's earlier zero-alert review is
  dated evidence under that review's access, not a current result inherited here. Public advisories, signatures,
  runtime prerequisites and private alerts have different coverage; report each actual outcome.
- The existing CPython/OpenSSL/FIPS and native deployment caveats in [DEPENDENCY-SECURITY.md](DEPENDENCY-SECURITY.md)
  remain. Do not claim SOC 2, ISO/IEC 27001, NIST CSF, HITRUST, FedRAMP or PCI DSS certification from source tests.
- Repeat high-risk negative tests and the complete exact-head GitHub gate for corrective PRs. Keep malformed data,
  failed runs and unsupported assumptions visible; do not reduce assertion/catalog coverage to obtain a pass.
