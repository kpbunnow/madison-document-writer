# Operating limits

Living page. It separates three kinds of limit:

- **Hard limits** are enforced in code. A request above one is refused before any write.
- **Measured capacity** is what synthetic measurement observed. It is not a promise.
- **Recommended ranges** are guidance. None is enforced, and none was invented from a single benchmark.

The browser never replaces helper enforcement. A refused request leaves the inspector's work on the device.

## Hard limits

| Limit | Value | Enforced by | What happens above it | Tests (below / at / above) | Operator action |
| --- | --- | --- | --- | --- | --- |
| Helper write request (case save, summary, draft backup, catalog review, PDF post) | 32 MiB (`server.MAX_BODY`), measured on the declared length before the body is read | Helper | HTTP 413 before reading the body; nothing is written. A case save gets "Invalid request size". The browser treats a 4xx as definitive and keeps the draft | `audit_security_boundaries.py` (-1, 0, MAX+1), `audit_helper_route_refusals.py`, `audit_backup_write_rules.py`, `audit_pdf_post_rules.py`, `audit_shared_records_route_rules.py` | Refer the case to an administrator. Copied diagnostics may include saved text length, not HTTP request bytes |
| Case lookup answer | 1,000 rows and 5 MiB of cleaned rows (`case_lookup.LIMIT`) | Helper | Refused before anything is imported ("The case response is too large. Nothing was imported.") | `audit_lookup.py`: 1,000 and 1,001 rows; exactly at and one byte over the byte limit (added December 7); oversized request gets 413 | Ask the report administrator |
| SSRS report download | 20 MiB (`ssrs_reports.MAX_BYTES`) | Helper | Refused | `audit_pinned_controls.py` (exactly at the limit is accepted), `audit_ssrs_reports.py` | Ask the report administrator |
| Trusted JSON connection (GIS) | 20 MiB (`trusted_connections.MAX_JSON_BYTES`) | Helper | Refused | `audit_pinned_controls.py` (at), `audit_r50_connections.py` (above) | None: Reports shows the lookup as unavailable |
| Open cases for one inspector | 3,000 (`inspector_cases.MAX_CASES`) | Helper | "The open-case report returned too many cases for one inspector. Ask the report administrator." | `audit_inspector_cases.py` (MAX+1) | Ask the report administrator |
| Inspectors in the open-case report | 200 (`MAX_INSPECTORS`) | Helper | Refused with an administrator message | `audit_inspector_cases.py` (MAX+1) | Ask the report administrator |
| One Reporting Index summary read for due dates | 8 MiB (`MAX_SUMMARY_BYTES`) | Helper | That case's due date shows Not confirmed | `audit_inspector_cases.py`: exactly at and one byte over (added December 7) | None |
| Distinct outstanding due dates on a document | 3 | Writer and helper (domain rule) | Readiness and helper refusal | See 03-DOMAIN-RULES.md | Combine dates |
| Correction reason / record note text | 1,000 / 4,000 characters | Browser field length | Typing stops at the limit | HTML `maxlength`; not separately tested | None |
| Helper diagnostic log | 2 MiB × 4 files (`helper.jsonl`); launcher log 1 MiB × 4 | Helper | Oldest file rotated out | `audit_logging.py` | None |

## Measured capacity (synthetic, Linux)

| Workload | Observed | Source |
| --- | --- | --- |
| Workspace opening | 3,000 cases: median 1.3 s ready | [WORKFLOW-PERFORMANCE-2026-12-07.md](WORKFLOW-PERFORMANCE-2026-12-07.md) |
| Edit/preview cycle | 500 cases: median 196 ms | same |
| Helper Reports read | 3,000 cases: 2.24 s | same |
| Shared cases on one share | 10,000 cases: `/reporting/index` about 3.2 KB per case (32 MB), citation history about 10 KB per citation (41 MB); both grow linearly | [LOAD-TEST-REVIEW.md](LOAD-TEST-REVIEW.md) |
| Long session | 600 edit cycles with flat resources | [LONG-SESSION-STABILITY.md](LONG-SESSION-STABILITY.md) |

**Not measured:**

- the size of one case record as issued documents accumulate;
- City PCs, SMB latency and native Windows.

## Recommended ranges

None is set. Setting one, such as a workspace case count or the number of documents per case record, is a capacity
restriction and needs an explicit owner decision first. The evidence above supports the sizes measured, not a
ceiling.

## Open decisions

- **Message for an oversized case save.** A case save above 32 MiB is refused definitively with the helper's terse
  "Invalid request size". The work is kept, but the message does not name a next step. That wording is pinned by
  retained-wording parity references, so changing it is a reviewed helper-wording change. Proposed: name the limit and
  "refer the case to an administrator". No real case near this size has been observed.
