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

## Abandoned loopback origin: dispositions

**Threat assumption.** The legitimate helper stops or crashes, and another local process (same or another account)
binds the same loopback port before it restarts. Browser storage belongs to the origin `http://127.0.0.1:<port>`, not
to the program, so a page served by that process is same-origin with the Writer.

**Existing protection.** The launcher proves the helper's identity with a fresh challenge/HMAC before it opens the
authenticated address; live exclusive binding prevents a second listener while the helper runs; the session token is
new for every helper process and lives only in page memory; API routes refuse missing/wrong tokens and foreign
Host/Origin/fetch-site values.

| Finding | Status | Evidence |
| --- | --- | --- |
| **A. Bootstrap secret reused across launches.** The bootstrap secret is stored in origin storage (`localStorage`) so a tab can reconnect. Before December 6, 2026 every launch reused the same secret. A replacement-served page could read it while the helper was stopped, and that secret then opened a full session on the next launch of the real helper. | **Fixed for passive theft.** `helper_session.prepare` issues a new secret on every launch; a secret read while the helper is stopped is from a finished launch and is refused. A damaged or shared session file is still refused, not silently replaced. **Not fixed:** code the replacement leaves at the origin, such as a service worker or a long-lived cached response, can run when the real helper returns and read the next launch's token or secret. That case belongs to C. | Reproduced before the fix: a Chromium page from a second server on the same port read the stored value, and `audit_r50_session.py::test_a_bootstrap_secret_from_an_earlier_launch_is_refused` received HTTP 200 for the earlier launch's secret. After the fix it receives 403, and the current launch's secret still returns the current token. The two earlier assertions that the secret survives a restart, and the browser restart scenario that reconnected a tab with the earlier secret, were deliberately changed: the browser scenario now shows the earlier secret refused and recovery after the launcher's new window. Independent AI review (not human or City review) found no other storage path for a surviving secret. |
| **B. An open tab sends its token and request body to a replacement listener.** `helper_transport.authFetch` does not authenticate the peer per request. | **Still open.** The token sent is the stopped helper's per-process token and opens nothing on the next launch (already true before December 6). The request body (case or draft data) and the replacement's response are not protected. A replacement can return a forged success, so a save could appear confirmed. | Request-layer probe recorded in [ASSURANCE-REVIEW.md](ASSURANCE-REVIEW.md); not a native exploit demonstration. |
| **C. A replacement-served page reads or plants origin data.** IndexedDB drafts and other origin data are readable by any page served at the origin, and it can register a service worker or cache responses that outlive it. | **Open, design limit.** No header or token change protects stored data from same-origin code, and the helper does not currently unregister workers or clear the origin cache. | Same Chromium reproduction as A. |

Strong closure of B and C requires a reviewed origin/transport design: for example, authenticated HTTPS with a
City-approved certificate/private-key lifecycle, or a trusted local application origin and peer-bound channel. Either
must address profile/storage migration, old-helper refusal, crash/restart/reconnect, identity renewal and failure
behavior, and keep secrets and case bodies off unconfirmed connections. A per-request HMAC or response signature would
narrow B (forged success would be detected) but not C, and must not be described as full closure. Do not introduce
custom cryptography, silently downgrade to raw HTTP, invent production keys or change release trust to clear these
findings. The practical deployment mitigation meanwhile is the account boundary: a single-user inspector PC with no
untrusted local processes reduces the exposure. It does not remove a hostile process already running as the inspector.

## Shared folder permissions

Locks, expected revisions and receipts are **cooperative**: they stop the program's own clients from overwriting each
other. They do not stop an account that can write the files directly. Protection against a malicious writer comes only
from NTFS/share permissions and the independent anchor, which IT configures and must verify natively; the item 5 hold
means no new native exercise verifies them here.

| Location | Inspectors need | Protects against a malicious writer by | Program-side check | Status of the permission |
| --- | --- | --- | --- | --- |
| Deployment program folder | Read and execute only | Write access limited to the release owner | Installer manifest/hash verification | Documented requirement ([01-ARCHITECTURE.md](01-ARCHITECTURE.md), [04-PITFALLS.md](04-PITFALLS.md)); IT verifies before rollout |
| `Case JSON Files` | Read/write for the helper's cases | Nothing beyond account trust: any inspector account can rewrite cases | Per-case integrity chain and registry; changes outside the program are detected when the anchor is intact | Required for normal work |
| `Case JSON Files\_administration` | Read only; administrator accounts read/write | Write limited to administrators | Override receipts are compared with the citation; the snow letter keeps a change history | **Proposed, not yet a documented requirement.** Today the helper writes here as whichever account runs it, so an inspector with write access can create an override receipt: the named administrator is recorded text, not an authenticated identity. With the restriction, the same request from an inspector account fails with an ordinary file error. The City decides whether to restrict it |
| `Documents To Be Mailed And Recorded` | Read/write | Nothing beyond account trust | Original PDFs are bound to operation receipts; a re-render never replaces an original | Required for normal work |
| `Reporting GIS` | Read/write | Nothing beyond account trust | Reporting Index is a cache rebuilt from verified cases | Required for normal work |
| Integrity anchor folder (locally configured by IT) | Create only; no modify or delete | Create-only ACL; the anchor is the trust root for detecting rollback | Damaged receipts make cases read-only until IT acts | Documented requirement; native proof open as [ACCEPTANCE-RECORD.md](ACCEPTANCE-RECORD.md) C6 |

A synthetic permissions test cannot establish these ACLs; record native verification in ACCEPTANCE-RECORD.md.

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
