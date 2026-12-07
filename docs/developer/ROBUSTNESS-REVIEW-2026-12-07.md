# Robustness and maintainability review, December 7, 2026

Review of six areas on main `c590a4702789792b9e06a1fa3c2e8d6312339325`:

1. inspector-workflow coverage;
2. operating limits;
3. backward compatibility;
4. support diagnostics;
5. failure and recovery messages;
6. a compatibility register.

The review started from what already exists. A change was made only where a gap was demonstrated. Everything here
uses synthetic data on Linux. It is not City, native Windows, Outlook, print, accessibility, privacy or legal
acceptance, and it does not show that no bugs remain.

## Gap map

| Area | Existing implementation and tests | Demonstrated gap | Action |
| --- | --- | --- | --- |
| 1. Workflow coverage | Production-browser suites with the real helper cover all five workflows (map below) | None in the workflows themselves. The unreadable-answer path of the save workflow was untested | Regression in `audit_case_store_port.js` (PR #669). No duplicate browser scenarios |
| 2. Operating limits | Helper hard limits; all but two tested above their boundary | Lookup answer size, lookup row count at 1,000, and summary read size had no at-boundary tests | Added below/at/above tests; [OPERATING-LIMITS.md](OPERATING-LIMITS.md) |
| 3. Compatibility | Migration, legacy reads, frozen print references, future-format refusal for case schema and backups | Nothing to fix. A future authoring version is not refused per document (see matrix) | Matrix below; no code change |
| 4. Diagnostics | Copy diagnostics with versions and checks; one exclusion assertion (`caseNumber`) | Cannot tell whether work is queued or unconfirmed without the person's case content | Allowlisted counts and privacy tests (PR #670); [SUPPORT-DIAGNOSTICS.md](SUPPORT-DIAGNOSTICS.md) |
| 5. Messages | Definitive/indefinite classification in `record_commit`; retained request; Confirm save | An HTML or empty helper answer showed Chromium's parser text to the inspector | Fixed (PR #669) |
| 6. Register | Scattered notes in architecture, domain rules and the helper facade review | No single register with retirement conditions | [COMPATIBILITY-REGISTER.md](COMPATIBILITY-REGISTER.md) |

## 1. Workflow-to-test map

Every scenario below runs the production page against a real loopback helper and real IndexedDB. Each asserts
persisted state (case files, events, summaries) and not only visible text.

| Workflow | Covered by | What it asserts | Faults it detects |
| --- | --- | --- | --- |
| Import → draft → issue → reopen | `tests/browser/audit_browser.js` (import lookup, issue through the helper, `openIssuedFromWorkspace`), `browser_r50_import.js`, `browser_r45.js`, `browser_startup.js` | One case file and one Reporting Index summary; `document.filed` event; no pending saves; a repeated import of the same inspection cannot create a second draft; restored drafts before navigation | Duplicate drafts, issuance without filing, lost device work at start-up |
| Correct an issued document | `audit_browser.js` (notice correction with a lost HTTP response; citation correction) | The original issued event is byte-identical; exactly one `correction.issued` after retry; same event identity; citation number kept; case details updated; revision print shows CORRECTED DOCUMENT | Altered original snapshot, duplicate correction, new citation number |
| Initial citation only, no follow-up | `tests/browser/browser_r30.js` | Citation heading on the draft; no repair column on the draft, the reopened document or the issued PDF; one delivered citation in Workspace; the case closes with no fabricated compliance or withdrawal; a mixed case stays open and keeps the other item's deadline | Wrong closure, extra documents, dated presentation |
| Refused or interrupted save → recovery | `audit_browser.js` (extension issuance with its response dropped after the commit; failed device persistence with emergency backup; backup restored into an empty profile without issuing), `audit_case_store_port.js`, `audit_record_commit_rules.js` (6,000 scenarios) | Exactly one `extension.issued` after retry; draft retained until confirmed; definitive 4xx clears the attempt; uncertain 5xx, proof failure and malformed or unreadable answers retain it | Duplicate commits, discarded work, claimed success |
| Reopen retained work → continue | `audit_browser.js` (partial reinspection note and record note survive reload, then continue), `browser_startup.js`, `audit_case_recovery_continuation.js`, `audit_import_recovery_continuation.js` | Restored selection and notes; unrelated notes kept; later work kept after recovery | Lost notes, wrong selection, recovery overwriting later work |

**New coverage.** The unreadable-answer regression (PR #669) fails on the earlier code with
`actual: Unexpected token '<', "<html>Bad "... is not valid JSON` and passes after the fix.

**Not added.** A new browser scenario for the unreadable answer. The browser path differs from the covered
lost-response path only in the message text, which the unit regression runs through the real transport and commit
owners.

## 3. Supported-format matrix

The case schema, authoring version, summary version and backup version are independent formats. Reading an older
format does not mean every current editing feature applies to it. Explicit adoption rules stay with their owners.

| Format | Read / open | Continue / edit | Save / reopen | Historical reprint or original PDF | Future version | Tests |
| --- | --- | --- | --- | --- | --- | --- |
| Case file schema 1–3 | Migrated on open | Yes, as schema 4/5 | Written at the current schema | Frozen snapshots kept | n/a | `audit_record_rules.js`, `audit_r26.js`, `audit_summary.js` |
| Case file schema 4 | Yes; legacy integrity status | Yes | Yes | Yes | n/a | Integrity and store suites |
| Case file schema 5 (current) | Yes; integrity verified | Yes | Yes; the helper refuses to downgrade | Yes | Schema 6: browser refuses ("written by a newer version of the program"); helper refuses to overwrite with an older schema | `audit_record_rules.js:69`, `audit_r26_helper.py` (`newer schema`) |
| Authoring versions up to 16 | Rendered with the rules they were issued under | Drafts keep their version; explicit adoption only where the domain rules allow it | Yes | Frozen print references | **Not refused per document.** Protected by the release gate (next section) | `R49`/`R51` print references, `audit_authoring*`, `authoring_expectations.cjs` |
| Reporting Index summary below 6 | Reports excludes it as an earlier format; due date `unknown` | n/a | Rewritten on the next save | n/a | **Treated as current.** The helper still requires the projection to match the verified case | `audit_report_projection.py`, `audit_inspector_cases.py` |
| Workspace backup 1 and 2 | Restored into an empty workspace | n/a | Exports version 2 | n/a | Version 3 refused | `audit_workspace_backup.js` |
| Draft recovery envelope 1 | Yes | Yes | Yes | n/a | Any other version refused | `case_recovery_checks.js`, recovery suites |
| Issued PDF originals | Opened by verified checksum | Never replaced | A different PDF under an existing name is refused | Original bytes only; no re-rendering | n/a | `audit_pdf_publication.py`, `audit_r40_pdf.py` |

**Release gate.** A newer authoring or summary format reaches the share only with a newer release. When the share
holds a newer or unverified release, an older helper pauses every shared write: HTTP 409 with `updateRequired`,
pinned in `audit_desktop_exit.py::test_shared_writes_pause_for_a_newer_or_unverified_release`. The launcher installs
the newer release before reuse (`audit_desktop_launch.py`). An older page could still *display* a newer document
during the window before it updates. That is a design limit, recorded here, and no per-document refusal was added.

**Wording.** The helper's shape refusal says "Expected a schema-3 or schema-4 Madison case file" although schema 5 is
current. It is used only where a record fails shape validation and is accurate about the remedy ("update all program
files together"). It was left unchanged: changing it is a helper-wording change for the owner.

## 5. Outcome, message and action map

| Outcome | Example trigger | What the inspector sees | Work and identity |
| --- | --- | --- | --- |
| Definitely not saved | Helper validation or conflict refusal (HTTP 4xx); helper not running | The helper's refusal reason, or "Start the current local helper to save this record change safely." / "Connect the current local helper and shared case folder. The document remains a draft." | Draft kept; the pending attempt is cleared because nothing was written |
| Outcome unknown | Network failure; HTTP 5xx; proof verification failure; malformed acknowledgment; unreadable answer (fixed in PR #669) | "The shared save could not be confirmed. Your exact request is retained. Reconnect and use Confirm save or Retry save." The helper's reason for a 5xx. "The local helper returned an incomplete response. Keep pending work and retry." The draft shows **Save confirmation needed** with **Confirm save** | Exact request and event identity retained; the retry cannot create a second document |
| Helper session changed | HTTP 403 after a helper restart | "The helper session changed or refused this request. Reload the program to reconnect; your device work is retained." | Retained |
| Conflict | Shared record changed elsewhere | Shared-change dialog comparing the two versions; nothing is overwritten silently | Both versions kept until the person chooses |
| Newer release on the share | Release gate | Update-required refusal (HTTP 409) | Retained |
| Saved | Helper acknowledgment with verified integrity proof | Return to Workspace with the case highlighted and focused | Pending entry removed only after the saved events and case details match |
| Pending secondary action | PDF filing or outbox; email draft | Saved work panel: "A filed marker alone does not prove that the PDF still exists." "Printing or opening Outlook does not confirm mailing, delivery or Accela recording." | The issued record stands; filing retries are independent |

The messages keep three distinctions:

- dispatch is not durability;
- a reachable helper is not a completed write;
- a timeout is not proof that nothing was written.

Focus and keyboard behavior did not change: no recovery control was added or moved.

## Open items

- **Owner decisions:**
  - wording for an oversized case save ([OPERATING-LIMITS.md](OPERATING-LIMITS.md));
  - the field list for copied diagnostics (PR #670);
  - the retirement decisions in [COMPATIBILITY-REGISTER.md](COMPATIBILITY-REGISTER.md).
- **Not measured:** case-record size as documents accumulate. Copied diagnostics now report each save's request size.
- **On hold:** native Windows/SMB interruption exercises, unless the owner resumes them.
