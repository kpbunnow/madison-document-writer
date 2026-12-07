# Release changelog

## 2026-12-07 R88 — Release package

Release package assigned on the owner's request after R87 (helper 2026.12.07.89, build 89; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R88 upgrades R87. Every PC still needs Python 3.14.

### Saving and recovery

- When the helper's answer to a save cannot be read (for example an HTML error page), the draft keeps the retry message and **Confirm save** instead of showing the browser's parser text (PR #669).
- A damaged device draft bundle is refused before any of it is restored, and damaged drafts are checked before recovery begins (PRs #655, #657, #659).
- Recovery backups are type-checked from the page to the helper (PR #654).

### Shared case folder and helper

- The helper refuses to write a case file the browser could not open (PR #642).
- A torn receipt is named, a stuck lock is logged, and stale temporary files are swept (PR #644).
- The desktop launcher opens Writer only for a helper that proves it holds this user's session, and every launch issues a new bootstrap secret (PRs #645, #649, #664).

### Support

- **Copy diagnostics** adds bounded counts of queued and unconfirmed work from a fixed allowlist, without case content or free-form text, and labels sizes accurately (PRs #670, #672).

### Maintenance

- The helper server, the largest browser files and the most complex functions are split into focused owners, and more modules are type-checked strictly. Behavior is unchanged; retained comparison tests confirm it (PRs #621–#641, #650, #653, #656).
- Mutation testing of the helper's business rules, risk-weighted coverage, a recovery drill, a CycloneDX SBOM and a provenance review (PRs #652, #658, #660–#662).
- Development tooling updates: ESLint advisories, the npm development group, and the Python development group (hypothesis, mypy_extensions, typing_extensions, librt, coverage). None is deployed (PRs #646, #648, #651). Dependabot alert reads cover every page (PR #673).
- Developer records: workflow measurements, maintainability assessment, repository settings, operating limits and the compatibility register (PRs #663, #665–#668, #671).

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. Native Windows, City printer and staff checks remain with S88-1 to S88-3.

## 2026-11-30 R87 — Release package

Release package assigned on the owner's request after R86 (helper 2026.11.30.88, build 88; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R87 upgrades R86. Every PC still needs Python 3.14.

### Order language

- A **Weights and Measures** checklist under MGO Chapter 22 adds 23 entries in eight groups, such as licensing, device accuracy, seals, pricing and motor fuel dispensers. The owner approved the wording for selection (PRs #562, #568).
- Every Weights and Measures charge is priced under the 1.08(3)(a) schedule row for 22.21(2): $200 for a first offense and $500 for a second or later one. The MC-2000 still prints the section the entry cites (PR #568).

### Citations and documents

- Citation numbers that differ only in letter case are treated as the same number, so a reused number cannot be issued again. Stored numbers are never rewritten (PR #563).
- A notice mailed ahead lists any due date on or before the mailing date before issuance, instead of being refused at save (PR #564).
- A correction's email selection is saved against its own recipients. The finalize banner counts several advisory notes correctly (PR #576).
- Shared citation history loads while an issue date is still incomplete. The prior-citation warning names the schedule's own warning period (PRs #579, #580).
- The worksheet distinguishes an item closed by its citation from a corrected one (PR #613).

### Reports

- One damaged summary no longer stops Reports from loading; the file is listed as unreadable (PR #563).
- Open violations, the workbook's Open violations column and the property card exclude snow items and items closed by their initial citation. The property card shows **Closed by citation** (PRs #564, #569).

### Work in progress and recovery

- Many delayed replies no longer overwrite later work or close a later dialog. This covers folder reads, batch saves, administrator tools, the lock assistant, imports, restores and shared replacements (PRs #570, #573, #575, #583–#590, #592, #596–#599, #602, #605).
- Recovery copies and proofs refreshed during recovery are saved durably, under the case's literal identity (PRs #599, #611).
- Case, document, item, charge and PDF identifiers are used as literal keys, so unusual identifiers cannot reach shared object properties (PRs #600, #601, #603, #604, #606–#608).
- The open-cases inspector menu is held while that inspector's list loads (PR #577).

### Shared case folder and helper

- An abandoned lock from a PC whose clock ran ahead can be released (PR #563).
- Damaged summaries and auxiliary records are isolated, and diagnostics are preserved (PRs #566, #567, #574).
- A summary write takes the same case lock as the case save (PR #580).

### Maintenance

- The helper's case store is split into eight focused modules. The most complex Python and browser functions are split into named checks. The largest browser files are split, and type checking covers more modules. Behavior is unchanged, and retained comparison tests confirm it (PRs #578, #581, #582, #615–#619).
- coverage 7.17.5 and the 2026-11-27 dependency review (PR #565). The manual no longer accumulates Word styles (PR #609).

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. Native Windows, City printer and staff checks remain with S87-1 to S87-4.

## 2026-11-23 R86 — Release package

Release package assigned on the owner's request after R85 (helper 2026.11.23.87, build 87; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R86 upgrades R85. Every PC still needs Python 3.14.

### Citations

- Issuing a citation is refused when its citation number is already in use on another shared case. The message names that case, and nothing is written (PRs #557, #560).
- Browser and helper read ordinances, tiers and money identically, including unusual spaces and non-ASCII digits. Schedule edges are pinned by tests (PRs #546, #555).

### Corrections and recovery

- A correction no longer records a false "Email recipients" change, so a correction with no real change cannot be issued (PR #548).
- Recover unfinished work marks the chosen copy and keeps keyboard focus on it (PRs #549, #555).

### Shared case folder

- Damaged requests and damaged shared files are refused with clear messages instead of a generic error. When an unreadable, linked, duplicate or unverifiable case file blocks citation pricing, the message names the file to review (PRs #547, #556, #555, #560).
- Saves and opens no longer read every shared case. At 10,000 cases, opening a case drops from about 0.5 s to 50 ms, and filing a cited case from about 13 s to under 0.2 s (PR #551).
- When the City parcel layer is unreachable, Reports stops after two failed lookups instead of waiting on every batch (PRs #553, #555).

### Screens and manual

- Workspace, editor and Reports controls are consolidated and spaced consistently (PRs #541, #545).
- In the Dark theme, these are now readable:
  - the correction change table;
  - the recovery rows;
  - the correction draft label;
  - links on the document paper;
  - the map attribution.

  (PRs #549, #559.)
- The program manual is searchable and cross-linked, with Dark-theme screenshots and captioned videos, including new citation, correction and recovery videos (PRs #543, #544, #552).

### Maintenance

- Node 24.22.3, Playwright 1.65.1 with Chromium 159, hash-pinned pip 26.3, and weekly dependency advisory monitoring (PRs #538–#540, #542).
- Browser tests no longer depend on timing or on the current year (PRs #550, #558).

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. Native Windows, City printer and staff checks remain with S86-1 to S86-4.

## 2026-11-16 R85 — Release package

Release package assigned on the owner's request after R84 (helper 2026.11.16.86, build 86; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R85 upgrades R84. Every PC still needs Python 3.14.

### Citations

- Workspace lists an initial citation once. Its internal deadline record is no longer shown as a second issued letter, and that record stays visible if its citation packet is missing (PR #536).
- An initial citation draft shows the citation heading and the approved initial-citation wording before it is issued (PR #536).
- A packet in which every cited violation is Citation only — no follow-up omits the empty repair Due Date column. Mixed cases keep their deadlines, corrections keep their source layout, and earlier issued packets are unchanged (PR #536).

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. Native Windows, City printer and staff checks remain with S85-1 and S85-2.

## 2026-11-16 R84 — Release package

Release package assigned on the owner's request after R83 (helper 2026.11.16.85, build 85; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R84 upgrades R83. Every PC still needs Python 3.14.

### Citations

- New citation packets contain the Court, Agency and Defendant copies, without the Inspector page. Issued four-copy packets and their corrections keep their own copies (PR #534).
- An initial-inspection Citation import offers **Citation only — no follow-up** in each selected violation's due-date cell (PR #534):
  - the item's repair deadline is cleared, and only that item is affected;
  - other violations keep their deadlines and keep the case open;
  - the case closes at initial issuance only when no other violation needs follow-up and no occupancy restriction is active.
- A later worksheet carries a citation-only item read-only. The item is excluded from observations, deadlines, new citations and compliance counts (PR #534).
- Reports keep each citation-only item's closure date and count the case as closed when its initial citation closed it (PR #534).
- Tab skips the violation section, Cite, the shared-date checkbox, the due-date option and the date. Location headings, location text and reorder controls stay reachable (PR #534).

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. Native Windows, City printer and staff checks remain with S84-1 and S84-2.

## 2026-11-15 R83 — Release package

Release package assigned on the owner's request after R82 (helper 2026.11.15.84, build 84; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R83 upgrades R82. Every PC still needs Python 3.14.

### Fewer steps in case work

- A fill-in bubble no longer opens a text box. Select it (click or Tab) and start typing: the first letter replaces the bubble and the rest goes straight into the order text. Tab and Shift+Tab move between open bubbles, Undo restores the bubble, and plain-text paste fills it (PRs #508, #510).

### Corrections

- An owner mailing line that the Accela report repeats, usually the street line, prints once on drafts, citations, owner copies and newly issued documents. Numbered floor and unit lines are kept. Issued documents keep their printed lines (PRs #507, #510).
- A case lookup or import confirmation cancelled by leaving Import, and a Reports load superseded by a newer one, no longer apply their late results (PR #521).
- Dragging an item to reorder it is abandoned, not applied, when the document or table was replaced during the drag (PR #529).
- The helper reads parcel numbers, owner mailing lines and street keys with the same whitespace and digit rules as the browser (PR #525).

### Maintenance

- The 90+ maintainability plan, phases 0 to 7 (PRs #511 to #532):
  - complexity reductions in the helper and Writer, with differential checks against the retained originals;
  - calculation phases with explicit lookups;
  - checked save and acknowledgment contracts;
  - tests that construct real owners instead of the whole application;
  - cross-runtime rule inventories, diagnostics runbooks and the final assessment.
- There is no intended change in behavior beyond the items above.

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. Native Windows and staff checks remain with S83-1 and S83-2.

## 2026-11-13 R82 — Release package

Release package assigned on the owner's request after R81 (helper 2026.11.13.83, build 83; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R82 upgrades R81. Every PC still needs Python 3.14.

### Fewer steps in case work

- A fill-in bubble is typed in place: click it (or focus it and press Enter) and a text box opens at the same spot in the sentence; the Add corrective-action detail pop-up is gone. Enter or clicking away writes the detail and moves to the next bubble; Escape or an empty box leaves the bubble unchanged (PR #500).
- Open cases by inspector is now the first card on Workspace, followed by Start case work (PR #500).

### Maintenance

- Writer services are grouped into labelled areas with shared base helpers, and a check keeps cross-area dependencies from growing; no change in behavior (PR #499).

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. Native Windows and staff checks remain with S82-1 and S82-2.

## 2026-11-13 R81 — Release package

Release package assigned on the owner's request after R80 (helper 2026.11.13.82, build 82; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R81 upgrades R80. Every PC still needs Python 3.14.

### Fewer steps in case work

- Workspace remembers the inspector last chosen in Open cases by inspector and shows that inspector's open cases when Workspace opens; one click on a case starts its review (PRs #482, #484).
- With six or more cases, Find a case on Workspace highlights matching rows as you type and Enter moves to the first match; no case is hidden (PR #482).
- In a reinspection, Mark the rest records Corrected or No change for every item still without a result, with Undo for exactly those results (PR #482).
- The editor's Fix next issue button steps through each remaining required check, opening Review for checks that are not tied to a field (PR #485).

### Order language and items

- The order-language picker adds Favorites (star a card) and Recently used lists, kept per browser profile (PR #480).
- A new item takes the location heading of the item before it; due dates are never copied and stay blank until entered (PR #480).
- After a blank is filled, focus moves to the next blank (PR #480).
- Worksheet edits are kept across Undo and later edits, and picker shortcuts keep their scope (PR #483).

### Speed

- Workspace refreshes reuse unchanged case rows: refreshes measured about 64–71% faster at 50, 200 and 500 cases (PR #487).
- The picker and Reports compute selected items and report columns once per screen (PR #490).

### Staff guides

- The quick guides are generated from tagged sections of the manual, so they always match it (PR #491).

### Maintenance

- Internal clean-up with no intended change in behavior: retired Workspace filters, startup wiring and CSS; full-screen test copies replaced by behavior contracts; notice rendering, Reports services and new-document creation split into smaller functions; CI evidence uploads retry (PRs #481, #486, #488, #489, #492, #493, #496, #497).

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. Native Windows and staff checks remain with S81-1 and S81-2.

## 2026-11-13 R80 — Release package

Release package assigned on the owner's request after R79 (helper 2026.11.13.81, build 81; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R80 upgrades R79. Every PC still needs Python 3.14.

### Case work

- Workspace's Start case work area takes a case number directly (Find Case Inspections or Enter); Import inspection still opens the open-cases-by-inspector list (PR #477).
- When every inspection returned for an existing case has already been used, the import window shows only Continue existing case, without an empty import section or a disabled import button.
- A case opened from Reports is highlighted in Workspace and scrolled into view; Continue existing case for a case with nothing to open highlights its row (PR #478).

### Messages and speed

- The latest ordinary success message replaces earlier ones on the same screen or dialog; Details opens Message history, which keeps every message. Undo, progress, warnings and errors stay separate.
- An unchanged document preview is not re-paginated on every refresh, which makes long notices noticeably quicker to work with. Print is unaffected.

### Staff guides

- The Case lookup and Case workflow guides now match the manual for the Workspace lookup and the Continue existing case panel.

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. Native Windows and staff checks remain with S80-1 and S80-2.

## 2026-11-12 R79 — Release package

Release package assigned on the owner's request after R78 (helper 2026.11.12.80, build 80; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R79 upgrades R78. Every PC still needs Python 3.14.

### Workspace issued documents

- The Issued documents column lists every issued document for the case, newest first, as a document-type link with its issue date. Withdrawn, replaced and revised documents say so beside the date. Selecting a link opens that document's record, where its PDF and actions are (PR #474).
- The separate View issued PDF, Open record and All documents controls are removed. Drafts are listed under Case options → In progress.
- A document's date and status stay together, so a status such as Withdrawn no longer sits alone on its own line (PR #475).

### Import review

- The Source and import details section is removed from import review. Inspection choices, availability reasons, warnings, blockers and the case-change review are unchanged.

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. Native Windows and staff checks remain with S79-1 and S79-2.

## 2026-11-11 R78 — Release package

Release package assigned on the owner's request after R77 (helper 2026.11.11.79, build 79; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R78 upgrades R77. Every PC still needs Python 3.14.

### Order-language picker

- Consolidated Order Language is shown as **Violation Categories**, with title-case category names (Interior Surfaces, Doors and Security). The picker's left-hand list shows only the Violation Categories; Earlier checklists and their groups are gone from it.
- A search still covers every checklist, so language found only in an earlier checklist (snow removal, erosion control, grass) can still be added; those results are labelled as earlier checklists.
- Keep adding items and Save draft & return to Workspace are removed from the picker; it stays open after each pick until Done adding.

### Document editor

- The document's state (for example Draft · not issued) moves into the header line beside the case number and type; the separate status row, the Saved on this device · Saved work & connection row and the Violation items instruction line are removed.
- Recipients, Violation Items, Review and the readiness summary share one task bar, with the working document directly beneath it. Issued documents offer Back to Workspace in the header. The header line wraps on phones.

### Workspace

- Workspace lists every loaded case with five columns: Property / case, Issued documents, Next due, Inspector and Action. Each case links straight to its latest issued document and an All documents side panel (drafts, then issued, replaced and withdrawn history, newest first). Warnings appear with the affected case. Workspace search, More views, All inspectors and the summary counters are removed (PR #471). The case options summary says "1 other task" in the singular.

### Recipients, copies and search

- Stephen Sundstrom's current inspector badge is 5603.
- Recipients links to Wisconsin DFI's registered-agent search in a new tab.
- New property-owner CCs beside a Violator omit consecutive duplicate address lines while retaining distinct mailing details, raw case facts and earlier issued output.
- Screen search results highlight matching text across case lists, order language, Reports lookups and the deposit schedule. Order-language aliases and ordinance searches retain their existing matching/ranking rules.

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. Native Windows and staff checks remain with S78-1 to S78-3.

## 2026-11-10 R77 — Release package

Release package assigned on the owner's request after R76 (helper 2026.11.10.78, build 78; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R77 upgrades R76. Every PC still needs Python 3.14.

### Order language: search, grouping and repeated entries

- **Ordinance search is exact.** Typing 27.04(2)(g) lists only the entries that cite 27.04(2)(g) or a narrower part such as 27.04(2)(g)5 (14 entries; the old search returned 28 mixed results). Parent and sibling sections, such as 27.04(2) and 27.04(2)(c), sit in a closed "Show related sections" fold under the results. Digits inside wording no longer match.
- **Word search ranks and understands more.** Title matches come first, words match from their start, and "smoke detector", "outlet/receptacle" and "debris" find the entries staff expect.
- **Results are grouped under headings.** Each checklist and group has its own sticky heading. Consolidated Order Language comes first, and the earlier checklists are labelled as such in the results and in the group list. Each entry leads with its ordinance. An earlier-checklist entry notes when Consolidated Order Language has language for the same ordinance.
- **Status badges appear only on Review catalog.** The picker and Browse language no longer show "Standard · formal approval not recorded" on every entry.
- **An entry can be added more than once.** Once an entry is on the notice its card shows Add again, which adds another stock copy as its own numbered item to edit. The card reads "On this notice ×N"; a copy is removed with its × in Violation Items. The snow removal item can still be added only once.
- **Identical copies are warned about, not blocked.** If two items repeat the same wording word for word, the notice check asks for a location or an edit so the owner can tell them apart; issuing is not blocked.
- **Copies carry onto citations and extensions.** On a citation each copy is a separate charge with its own deposit, and the repeat-offense count already applies. The helper no longer refuses an original notice that contains the same library entry twice.
- **Undo restores the right copy.** Undoing the removal of one copy of a repeated entry now puts that copy back; before, it was refused whenever another copy of the same entry remained.

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. Native Windows and staff checks remain with S77-1 and S77-2.

## 2026-11-10 R76 — Release package

Release package assigned on the owner's request after R75 (helper 2026.11.10.77, build 77; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R76 upgrades R75. Every PC still needs Python 3.14.

### Import inspection reads the live Accela reports

- Open cases by inspector and Find Case Inspections now read the division's two SSRS reports on entreports.cityofmadison.com — DocumenGeneratorImport for one case and OpenEnforcementCases_BI for the open cases — with each person's own Windows sign-in. The PC must be on the City network or VPN, and each person needs access to the Enforcement reports in the Reports portal.
- The direct SQL connection is gone: no SQL permission, SQL client or certificate workaround is needed. The `server` and `database` lines in `Case Lookup/settings.json` are ignored; `enabled` still turns lookup off.
- Inspectors appear by the full name the open-case report prints. The report decides which cases are open; a change saved to a report applies at once, as long as its name, parameters and column names stay the same.
- Lookup problems show an `SSRS_` code that says what to check (for example `SSRS_403`: no permission to run the report). CASE-LOOKUP-GUIDE lists every code. Answers that are not the expected report data (a sign-in page, another report, a changed row layout, a document type declaration) are refused and nothing is imported.
- Tools & settings → Connection & setup now reads Case lookup configuration, Case lookup Windows support and Report server connection.

### Other changes

- The Reports deposit schedule follows the current day until a date is chosen, so a Reports page left open past midnight no longer shows yesterday's schedule.
- New desktop icon (Extension / Official Notice artwork).

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. Nothing here has been run against the real report server; SSRS-1 to SSRS-7 and S76-1 cover it.

## 2026-11-06 R75 — Release package

Release package assigned on the owner's request after R74 (helper 2026.11.06.76, build 76; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R75 upgrades R74. **R75 needs Python 3.14 or later on every PC** (see the first item).

### Python 3.14 is now required

- Document Writer, its launchers and its installer now require **Python 3.14 or later** (64-bit, with the `py` launcher). A PC with an earlier Python shows "Python 3.14 or later was not found. Ask IT to install Python 3.14 and enable its launcher." and does not start. The Windows diagnostic batch file prefers `py -3.14`.
- Only the Python 3.14 address-parser component ships. Python 3.15 runs the program, but without the address parser (the older standardizer is used) until its component is published; 3.15 is reported as not yet supported for the parser.

### Case database

- All four lookups (case lookup, inspector list, inspector names, open cases) now read the database named in `Case Lookup/settings.json`; a missing or blank database means `AccelaReporting`. Open-case lists and kept names are cached per configuration, so changing the setting never serves stale results. If your login's default database was different from `AccelaReporting` for the case-number lookup, set `database` in `settings.json` (see CASE-LOOKUP-GUIDE).
- An inspector excluded by full name is refused for case lists even when the inspector list has expired from the helper's memory; if the list cannot be read the request is refused.

### Workspace and exit

- Clearing a past session's workspace at start can no longer stop Document Writer from starting: if it cannot be cleared, the work is kept and a notice says so.
- Exit Document Writer states accurately what was cleared and what was kept (cases awaiting save confirmation, queued saves and PDF transfers), and its confirmation now covers the clearing information.
- A failed PDF hand-off no longer leaves an unused PDF or blank viewer windows behind, and a recipient field keeps what you typed through screen refreshes.

### Speed and reliability

- Workspace, Reports and open-case calculations reuse their inputs within one operation (document grouping, summary reads), with the same results.
- Deployment preparation refuses linked folders even when run from the command line, and Windows private-session checks no longer pick up PowerShell 7 modules.

### Release verification

- The full local gate (on Python 3.14) and GitHub's Full gate and Windows recovery checks passed on the exact release head. None of this has been exercised on City PCs; PY-1, SQL-2 and the carried items cover it.

## 2026-11-05 R74 — Release package

Release package assigned on the owner's request after R73 (helper 2026.11.05.75, build 75; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R74 upgrades R73.

### Import inspection

- Selecting an open case, or choosing Find Case Inspections, opens an import window over the page that looks up the case's inspections. A single eligible inspection is shown with "One inspection is available" and is imported only after it is confirmed (it no longer opens a draft by itself); with several, one is chosen and confirmed. Exit stops a running lookup and returns to the open cases or the case-number box (the typed number is kept); Save draft & return to Workspace is in the window.
- Open-case due dates are shown only when they match the saved, verified case; otherwise the column says Not confirmed and those cases follow the dated ones.
- An inspector excluded by full name is refused for case lists as well as hidden from the picker.

### Workspace cleared on close

- Exit Document Writer clears the workspace (cases, drafts, worksheets, notes, import work) after the program stops; unfinished work is listed with Download workspace backup and must be confirmed. If Document Writer was closed without Exit, the next start clears saved work and offers unfinished work for clearing. Queued shared saves and PDF transfers, and a case with a pending save confirmation, are kept; a page reload clears nothing. Clearing is serialized and a refused device save keeps the work.

### Corrections from the code review of 2026-11-04

- A Reinspection Notice issues when outstanding items are past due or due today, with their dates unchanged.
- The helper refuses a new visit dated after its recording day and new notices/extensions/citations whose distinct due dates are less than seven days apart; a scheduled mandatory-appearance citation draft can be backed up without a deposit.
- Removing a case clears its own record notes and walkthrough, so an emptied workspace can restore a backup; restoring an import no longer overwrites other cases' notes or walkthrough.
- Reports: a later withdrawal no longer changes an earlier snow open count; Repeat cases by owner no longer counts filed snow cases as open; the timeline's Withdrawn filter includes document withdrawals.
- Deployment preparation verifies the release before writing, refuses linked roots, keeps replaced files and rolls back a failed update.

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. None of these changes has been exercised on City PCs, the City share or the City database; OCL-18, CLR-1, CLR-2 and the carried items cover them.

## 2026-11-04 R73 — Release package

Release package assigned on the owner's request after R72 (helper 2026.11.04.74, build 74; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R73 upgrades R72.

### Recipients and citations

- A manually entered Copy or Violator address now accepts a PO Box mailing line as well as a numbered street; the recipient name and the city, state and ZIP are still required. The registered-agent fallback remains street-only.
- Citation pricing offers Automatic, First, Second and Third violation levels. A manual level needs the existing approved source and reason and uses the configured schedule; Automatic clears the override. Issued records and correction pricing are unchanged.
- Discarding the only draft of a case that was never issued or saved clears its copies, email recipients and owner-copy choice, so the next notice for that case starts with default recipients. A case with any document, event, saved checkpoint or other draft keeps them.

### Worksheets

- When an action is unavailable because nothing is outstanding, the reason now says whether a result is still needed on every violation item or every item is already corrected or withdrawn (it used to say only "No outstanding items for this action.").

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. PO Box recipients and the violation-level dropdown have not been exercised against City data or printing; PO-1 and LVL-1 cover them.

## 2026-11-03 R72 — Release package

Release package assigned on the owner's request after R71 (helper 2026.11.03.73, build 73; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R72 upgrades R71.

### Inspector open cases

- Each open case is its own bubble. Selecting a bubble looks the case up (Find case inspections), clears the previously selected case and its inspections, and the case number is no longer underlined.
- Inspection details are shorter: the inspector on the first line, then the inspection type, date and status on the second, showing only the returned values.
- A new Due column at the right of each bubble shows the soonest outstanding due date on the last document issued for the case (notice, extension, citation or any other issued document with deadlines). Cases with no order issued are blank and are listed first, then the list runs from most overdue to furthest away. The date is as current as the case's last save to the shared folder; if the shared case folder cannot be read the list says due dates are not available.
- Alice Duncan-Graves, Gregg May, Jessica Price and Phil Grupe are always left off the inspector list, in addition to any names an administrator excludes.

### Maintenance

- Table styles moved into the reviewed screen CSS, shared cache and report-grid code consolidated, and retired shared-search test scaffolding removed. No visible change.

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. The due-date column and the bubble behavior have not been exercised against the City's live data; OCL-15 to OCL-17 cover them.

## 2026-11-03 R71 — Release package

Release package assigned on the owner's request after R70 (helper 2026.11.03.72, build 72; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R71 upgrades R70.

### Notice items

- A new Sort by due date button sits right after Apply date to selected items on a new Official Notice draft. It puts the violation items in due-date order, soonest first, inside each location heading (a notice with no headings sorts as a whole). Undated items go last, equal dates keep their order, the item numbers follow, and Undo in the message restores the earlier order. It is not offered on a reinspection worksheet or on a draft that cannot reorder its items.

### Shared case records

- A case whose file was deleted from the shared folder for good, but whose number the migration registry still retains, could never be saved again (the save was refused with "This case's migration history conflicts with the evidence the program retained"). The next save now restarts the case's history automatically, at the owner's direction, without administrator approval. Nothing retained is deleted: the old registry entry and any external anchor stay, the new history records the prior anchored commit, and the case's integrity label ends "history restarted <date> because the case file was missing". A file for that number that is on the share but cannot be used (a link, for example) still refuses the save, and a present file whose history differs from the registry still conflicts.

### Removed

- The unreachable shared-record search is removed from the program and the helper (the Search shared case records dialog, the helper's search and by-inspector routes, and helper/open_cases.py, which is no longer installed). Nothing visible to staff changes; every case still comes in through Import inspection.

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. The history restart was tested in scratch folders on Linux only (with and without an external anchor); it has not been run against a Windows share or the City's anchor folder, which RESTART-1 covers.

## 2026-11-03 R70 — Release package

Release package assigned on the owner's request after the first City test of R69 (helper 2026.11.03.71, build 71; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R70 upgrades R69.

### Import list

- Inspectors whose name is not in the workflow tables were shown by user ID. They are still listed at once, and a second query now fills in their full names a few seconds later (the user ID stays if that query is slow or fails). The helper keeps the names with the list.
- Looking up the full names no longer blocks choosing an inspector (they load in their own slot instead of holding the list), a repeated names reply stays complete, and a person the administrator excludes disappears from the picker, clears a selection already made and discards a case list still loading (PR #404, the owner's review of the name loading).
- The case number is now the control that imports a case; the separate Import column is gone. Case number and address stay on one line and only the description wraps.
- A document or worksheet opened from the Import screen starts at its top instead of at the Import page's scroll position.

### Removed

- Search shared case records is removed from Tools & settings, the Workspace start area and the empty-search offer; every case comes in through Import inspection. The Tools list now has nine actions.

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. The name query cannot run in the development environment; City acceptance items OCL-11 to OCL-14 exercise it.

## 2026-11-03 R69 — Release package

Release package assigned on the owner's request after the first City test of R68 (helper 2026.11.03.70, build 70; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R69 upgrades R68.

### Open cases by inspector

- The inspector list is faster: names now come only from the workflow tables for people with open cases, and the checked list is kept for 30 minutes in the helper. The first load can still take up to a minute, so the screen says so.
- Two new buttons, Refresh inspector list and Refresh open cases, reload from the database. A closed case leaves the list once the reporting database has caught up with Accela.
- The open cases are shown as a table with Case number, Address and Description in the same formatting. The latest inspection details are no longer shown; Import still runs Find Case Inspections for the chosen case.

### Start screen

- On a City PC, Document Writer opens on Import inspection and starts loading the inspector list. It opens on the Workspace instead when a draft, worksheet, pending item or typed case number needs attention.

### Removed

- The Import an SSRS Excel report instead function is removed (the file card, drag and drop, and the spreadsheet reader). Every import comes from the case database; the helper no longer tells staff to use an Excel report.

### Corrections from review

- Overlapping inspector and case requests no longer leave the loading state stuck; startup keeps pending record actions visible; malformed backup integrity input fails before anything is saved; malformed non-issued snapshots return a definite validation failure; damaged anchoring metadata cannot reject a save that is already committed; case files are read through the same verified handle so a link swapped in after the check cannot be followed. The development-only minimatch dependency is pinned at 11.0.1.

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. The real inspector queries cannot run in the development environment; City acceptance items OCL-1 to OCL-10 and S69-2 exercise them.

## 2026-11-02 R68 — Release package

Release package assigned on the owner's request after the development below (helper 2026.11.02.69, build 69; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R68 upgrades R67, which the owner confirmed installs and updates correctly. Install it on every PC that uses the shared case folder and have everyone fully restart Document Writer (Exit Document Writer, then the desktop icon); a PC left on R67 is told to restart and cannot save to the shared folder.

### Open cases by inspector

- Import inspection opens with an Open cases by inspector card above the case-number lookup. Choose an inspector, then Show open cases. The list shows each open enforcement case's case number, address, description and the latest inspection's type, status and date; the search box narrows it by case number, address or description as you type, and Refresh reloads it and shows when it was loaded. Choose Import on a case to fill the case number and run Find Case Inspections for it, so the import rules, reuse checks and snow handling are unchanged. Import is unavailable while a lookup runs or another import waits for review. A failure shows a plain message with Try again, and the case-number lookup stays available. The list is not saved.
- The lookup button and heading are renamed from Find Accela inspection to Find Case Inspections; the function is unchanged.
- The helper runs two fixed read-only queries taken from the division's Open_Enforcement_Cases report on the already trusted SQL server, as the signed-in Windows account (the account also needs read access to BI_ENF_WORKFLOW and BI_ENF_WORKFLOW_HISTORY). The inspector is chosen by Accela user ID. An optional shared file, Case Lookup/excluded-inspectors.json, lists staff (names or user IDs, % as a wildcard) who never appear. The Excel/CSV import stays available as a fallback until the City confirms the list on a real PC.

### Corrections and decisions

- Anchor receipts are now written without a temporary file, so an anchor folder that lets the account create files but not rename or delete them works (acceptance item C6); an unreadable receipt stops verification with a message that IT must remove it.
- Browse language and the Select for this notice picker open on Approved and standard, so the bundled language the owner approved for selection is listed before the division records reviews.
- A completely blank Violator row is dropped when Recipients is closed; a partly filled Violator row is still refused with a message naming the Violator.
- A case left with only its saved details (no document, draft or recorded event), for example after a new import's notice draft was discarded, can start its notice again from its Initial Inspection instead of being refused.
- Staff guides, the program manual and the repeat-offense wording now say that charges counted by property (for example erosion control under MGO chapter 37) still count repeats by property.

### Release verification

- The full local gate and GitHub's Full gate passed on the exact release head. The real inspector queries cannot run in the development environment; the City acceptance items OCL-1 to OCL-8 exercise them. Development tools (hypothesis, PyYAML, vulture, eslint) were updated; none ships in the program.

## 2026-10-31 R67 — Release package

Release package assigned on the owner's request after the development below (helper 2026.10.31.68, build 68; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed. R66 was never published; R67 replaces R64, R65 and R66. Install R67 on every PC that uses the shared case folder and have everyone fully restart Document Writer (Exit Document Writer, then the desktop icon) the day it goes out: a PC still on an older release prints a Violator as an ordinary copy.

### Violator contact

- A recipient on the Copies list can be set to Violator. The Violator replaces the owner as the main contact: the mailing address block and, on a citation, the defendant. The owner prints under CC unless Also copy the property owner is cleared for that case. Only one Violator is allowed per case (choosing another demotes the first to a Copy), a Violator without a usable address is refused, and snow removal cases ignore the Violator and keep the owner. Repeat offenses are counted against the Violator's address, in both the Writer and the helper. The summary and Reports keep the owner key. Readiness checks about the mailing block lead to Recipients.

### Newest release required

- Opening Document Writer now installs the newest deployed release and refuses to continue on an older one. An out-of-date copy is blocked from saving to the shared case folder and told to restart; the launcher stops a running older helper through an authenticated shutdown request.

### Integrity anchoring

- Anchoring runs at most once per City day and writes complete digests, and verification reads only back to the newest complete digest, so the cost no longer grows with every save.

### Order language

- The owner approved the 123 bundled draft order-language entries that have an ordinance section for selection on 2026-10-31 (three had their section filled in: Unsecured Vacant Building 27.085(2)(a), Smoke Alarms 27.05(2)(w), Plumbing work without required approval 18.08). Seven entries with no determinable section stay blocked until the division supplies one. Approved entries appear under Approved and standard until the division records reviews.
- Picking the snow removal item no longer traps a notice: the picker stays open, picking the item again restores the notice, and a refused pick says why. 34 section references no longer end with a period (for example 27.05(2)(g)1).

### Helper and records

- Case saves no longer lose their log record, legacy case-number migration intents are written on the right path, and Reinspection Notice due dates are corrected. Opening a case while the shared case folder is unreachable now says so (503) instead of reporting a missing case.
- The interface explains when Chrome is missing for PDF filing and when Correct is unavailable, and a reinspection can be resumed from case details.

### Release verification

- The browser suite adds a test that adds and removes every selectable order-language entry on a notice. The acceptance record carries SVIO-1 (approved), SVIO-2 to SVIO-4 and OL-1/OL-2.

## 2026-10-30 R66 — Corrected release package

Corrected package assigned on the owner's request after R65 could not start on an installed PC (helper 2026.10.30.67, build 67; authoring 16, case schema 5, summary 6, backup 2 unchanged). R65's runtime manifest did not list the new helper module open_cases.py, so the installed helper exited immediately with "local helper did not start". R66 carries it. Replace R65 with R66 everywhere; R65 must not be used. Everything else in R65 (the Reinspection Notice, open cases by inspector and the other changes below) is unchanged.

### Release verification

- A new test checks that every helper module a deployed file imports is itself deployed and that the server module imports from the deployed files alone, so this class of omission fails the gate. For this release the packaged deploy folder was also started and read at /dw-status before delivery.

## 2026-10-30 R65 — Release package

Release package assigned on the owner's request after the development below (helper 2026.10.30.66, build 66; authoring 16, case schema 5, summary 6, backup 2 unchanged). No existing stored format changes. A new document type, the Reinspection Notice, is added to case files: an installation older than R65 that shares the same case folder cannot validate or print one, so install R65 on every PC that uses the shared folder before issuing a Reinspection Notice.

### Reinspection Notice

- Reinspection and No Fee Reinspection results of a Reinspection are now importable. They open the reinspection worksheet, and the document created from the Accela status is the Reinspection Notice, headed "REINSPECTION - Building Inspection Official Notice", with the owner-supplied approved paragraph (the same for both results). The inspector records item results as usual; corrected items print ruled through with their confirmation date.
- Every due date stays exactly as assigned: it prints as text, cannot be edited, and a date that has already passed prints unchanged. The helper refuses a Reinspection Notice whose due dates differ from its source or that has no outstanding item, and it is refused on a case with the City Attorney. The case status becomes Reinspection (the case stays open) in Workspace and Reports. On other inspection types these results stay hidden.

### Open cases by inspector

- Search shared case records lists an inspector's open cases (or those with no assigned or a former inspector), soonest deadline first, using the Reports open-case rule and the verified Reporting Index summaries; the list says when case files could not be included. Selecting a case prompts to import a new inspection result and opens Import inspection with the case number ready. An import already waiting for the same case is continued; one for a different case must be finished first.

### Interface and documentation

- The Workspace queue button that opens an issued document with an unfiled PDF reads Open document to file PDF, so it no longer shares a name with the button that files the PDF. A guide for AI agents and automation (docs/agents/README.md) describes how the program runs, how to find controls and the safety rules.
- Staff guides, the program manual and the developer records describe the new behavior; version notes moved to docs/developer/VERSION-NOTES.md.

### Repository and tooling

- The program is licensed under the GNU General Public License, version 3 (LICENSE); a security policy, code-owner file and Dependabot configuration were added. Development tools were updated: axe-core 4.14.0, prettier 3.9.10, typing-extensions 4.16.0 and exceptiongroup 1.3.1 (esbuild, ruff and jsdom updates were declined for separate review).
- Release identity before this assignment was R64 (build 65); authoring, case schema, summary and backup versions are unchanged.

## 2026-10-30 R64 — Release package

Release package assigned on the owner's request after the maintainability plan (batches B1–B13), the bug-scan repairs and the interface clarifications below (helper 2026.10.30.65, build 65; authoring 16, case schema 5, summary 6, backup 2 unchanged). No stored format changes, so no data migration is needed.

### Bug-scan repairs

- A workspace backup with malformed integrity records is refused before anything is written. Case files that are links or not regular files are never read, listed, resolved, indexed or written through, and file names with control or bidirectional characters are dropped or refused.
- Malformed case records and bad parcel requests are answered with plain 400 messages and write nothing; unreadable case files get one plain message. Malformed integrity metadata makes one case invalid instead of failing the whole Reports index.
- The helper shows plain sentences instead of parser, Python or file-path text, and the migration conflict explains what happened and what to do. Reports reads today's date when asked, so a tab left open past midnight resets from the current day.
- Release identity before this assignment was R63 (build 64); authoring, case schema, summary and backup versions are unchanged.

### Clearer disabled controls and restore note

- The Start button on the import review points at the blocker message that explains why it is disabled. "Apply date to selected items" waits until at least one item is selected and names the selected count it reads. Restoring a withdrawn document says up front that the restore must change something in the document. No domain rule, stored format or release identity (R63, helper build 64) changes.

### Screen markup templates

- Convert every split string literal in the screen modules to `html` templates or single literals, with escaping and evaluation order unchanged, and ratchet screen modules at zero. Print renderers and approved-wording modules are untouched. No behavior, release identity (R63, helper build 64), stored format or print reference changes.

### Maintainability plan concluded

- Split the remaining long builders and handlers behind frozen-original comparisons that check output, error text, peer-call order and state effects; Python complexity findings fall from 13 to 5 and the long-function baseline from 92 to 48 findings.
- Ratchet split string literals in screen modules, classify the 67 whole-application evaluators with a reason or owner, and record the accepted exceptions and the maintainability contract in MAINTAINABILITY-ASSESSMENT.md. No behavior, release identity (R63, helper build 64), stored format or print reference changes.

### CI actions on Node 24

- Move the full-gate workflow's pinned actions off the deprecated Node 20 runtime: checkout v7.0.1, setup-node v7.1.0, setup-python v7.1.0 and upload-artifact v7.0.2, each still pinned to a full commit SHA. Their workflow inputs, the pinned Node/Python/Chromium toolchain and the gate itself are unchanged. CI only; no program, identity or format change.

### Screen dependency direction

- Compose case-status facts, rolling citation history, Workspace presentation, language views, overlays and repaint orchestration through scoped lazy inputs. Define icons directly in ui_icons. Preserve all twelve original function bodies apart from dependency access.
- Keep startup/listener positions, refusal barriers, live state, routing, disclosure/focus/caret and paint/enhancement order. Existing storage/helper/publication authority and frozen output remain unchanged.
- Add independent screen-owner behavior/wiring checks and require an acyclic Writer and Reports graph. Complete the interface/startup architecture audit and reconcile current ownership, roadmap and source/test indexes. R63/build 64 and all formats remain unchanged.

### Development verification policy

- Use targeted local checks before development PR submission; local full-gate and baseline runs are optional. Require the full GitHub gate and PR format on the current PR head before merge.
- Let automatic merged-main verification continue asynchronously, report pending status/run links, and investigate failures when reported. Preserve exact-source full-gate evidence requirements for release packaging.

### Shell presentation, print and storage boundaries

- Compose the screen frame through three lazy navigation/integrity/saved-work inputs, browser printing through six native/notification inputs, storage status through five capability/location/mode inputs and the write probe through five existing permission/helper/write/UI inputs. Constructors perform no work.
- Preserve printable clone cleanup, field values, frozen CSS, popup/download/timer behavior, escaped live diagnostics and original probe grant/request/error/render order. Core exports actual operations; existing publication, storage and helper authority remains unchanged.
- Add independent boundary tests and guards; update ownership and source/test indexes. Writer narrows from three cyclic modules to core/screens only, capped at two; Reports remains acyclic. R63/build 64 and all formats remain unchanged.

### Record and helper adapters

- Compose authenticated helper JSON requests and case-summary context through separate one-input integrity adapters. Preserve actual transport, GET/POST/error/verification order, projection facts and original write time.
- Define sourceDocFor in live writer_queries and evid/appendEvent in record_event_log without UI imports. Preserve source precedence, original clock/random IDs, chronological fallback, explicit dates/actors and payload/state behavior; no stronger identity or trust guarantee.
- Add independent tests/guards and update ownership, source/test indexes and roadmap. Shell is 57 lines smaller; Writer remains three cyclic modules and Reports acyclic. R63/build 64 and formats remain unchanged.

### Folder connection boundary

- Compose folder linking/restoration/permission grants through nine lazy native/capability/handle-store/helper/notification/render inputs. Preserve synchronous picker invocation, helper priority, handle assignment/persistence/flush order, quiet grant semantics and existing partial failure state.
- Core exports actual operations; the shell probe consumes the composed grant. Existing IndexedDB/helper/pending-write authority remains unchanged. All three moved and remaining shell bodies preserve logic apart from dependency access.
- Add independent tests/guards and update ownership, source/test indexes and roadmap. Shell is 82 lines smaller; Writer remains three cyclic modules and Reports acyclic. R63/build 64 and formats remain unchanged.

### Writer startup boundary

- Compose original bootStorage through fifteen explicit native/restore/readiness inputs. Preserve workspace lock lifetime/refusal UI, helper branches, exact restoration sequence/barrier and failure handling.
- Keep invocation at the original registration checkpoint; remove the emptied case_files module. Startup construction performs no work. Writer cycle narrows from four modules to three; Reports remains acyclic.
- Add independent lock/barrier/failure tests and tighten dependency guards; update ownership, source/test indexes and roadmap. R63/build 64 and formats remain unchanged.

### Workspace case actions and reinspection entry

- Compose draft discard, unsaved-case classification and workspace case removal through four lazy notification/walk/save/render inputs. Preserve pending-save refusals, checkpoint comparisons, filtering/lookup and await/dispatch order.
- Compose reinspection entry through twelve lazy day/feature/source/save/UI inputs. Preserve snow/integrity refusals, correction/draft/worksheet routing, imported result-date rules, source/head/identity and carried findings.
- Add independent tests/guards and update ownership, source/test indexes and roadmap. Case files shrinks to the original startup function; Writer remains four cyclic modules and Reports acyclic. R63/build 64 and formats remain unchanged.

### Local file and draft-save control boundaries

- Compose JSON download/picker controls through seven explicit native/notification/load inputs. Preserve MIME/raw text, click/remove order, four-second URL cleanup, cancellation/error messages and original loader dispatch.
- Compose save-status/debounce controls through six lazy DOM/context/storage/save/timer inputs. Preserve dirty/change counters, 1.5-second replacement timer, unavailable-IDB path and original status presentation; actual persistence/startup guards remain in their owners.
- Add independent tests/guards and update ownership, source/test indexes and roadmap. Case files is 72 lines smaller; Writer remains four cyclic modules and Reports acyclic. R63/build 64 and formats remain unchanged.

### Case-folder and index workflow boundary

- Compose folder listing/opening and summary/index rebuilding through seven explicit lazy notification/permission/projection/write/render/integrity/load inputs. Preserve original metadata fallbacks, permission checks, verify-before-load dispatch and summary/rebuild failure handling.
- Keep migration/shape rules, summary projection, helper verification/storage and startup in their existing owners. All four moved and remaining case-file function bodies preserve logic apart from dependency access.
- Add independent tests/guards and update source/test indexes, ownership and roadmap. Case files is 129 lines smaller; Writer remains four cyclic modules and Reports acyclic. R63/build 64 and formats remain unchanged.

### Address and recipient boundaries

- Define existing street/city/state/ZIP formatting and field validation in address_format, with private postal capitalization. Preserve every parsing rule and message.
- Compose recipient validation/normalization, previews and copy/email edits through two lazy parser/render inputs. Preserve accepted mailing lines, validation-before-normalization, correction case scoping and dirty/render order; case_files retains folder/save/startup work.
- Add independent tests and import/ambient guards; update ownership, source/test indexes and roadmap. Case files is 202 lines smaller; Writer remains four cyclic modules and Reports acyclic. R63/build 64 and formats remain unchanged.

### Writer utility ownership

- Move fmtDate/longDate/fmtTime to presentation_format and splitOwner to mailing_rules; define rnd12 in record_ids and allItems in catalog_queries. Callers import defining owners directly; remove the emptied court_and_deposits module. All six function bodies remain unchanged.
- Preserve UTC display/date/time output, owner-line trimming, native eight-byte random suffix and fallback/error behavior, catalog order/metadata and original shallow-copy semantics. No new numbering, randomness or uniqueness guarantee is introduced.
- Add independent utility/boundary tests; update source/test indexes, ownership and remaining-work assessment. Writer remains four cyclic modules and Reports acyclic; R63/build 64 and stored formats remain unchanged.

### Document readiness boundary

- Compose document readiness through 14 explicit lazy day/address/feature-rule inputs. Preserve initial-citation preparation, every check/message/target and rule concatenation order; existing service/helper authority remains unchanged.
- Move checks and their private import-status predicate out of court/deposits; screens use the actual composed operation. Remaining format/identity/catalog utilities have no UI dependency. Writer cycle narrows from five modules to four; Reports remains acyclic.
- Add independent readiness/rule-order/refusal tests and tighten dependency guards; update ownership, test/source indexes and roadmap. Retain R63/build 64 and stored formats; no acceptance or deployment decision is changed.

### Document feedback and approved-source boundaries

- Compose notifications/undo and contextual corrective-detail editing through four lazy accessibility/lock/DOM/Event inputs. Preserve stale-document/item guards, text-node insertion, input event and close/focus order.
- Compose approved block selection and frozen document sources through four lazy snow/initial-citation/body/block inputs. Preserve live/correction/frozen precedence, cloning, special-format signer cutoffs, court/copy defaults and existing capture time.
- Add independent UI/source tests and boundary guards; update ownership, test/source indexes and roadmap. Court/deposits is 135 lines smaller. Writer retains five cyclic modules and Reports stays acyclic; R63/build 64 and formats remain unchanged.

### Court scheduling and citation charge boundaries

- Separate next-court-date and citation-number operations through three lazy day/clock/random inputs, with unchanged calendar helpers and number-collision scan. Native Date.now/Math.random remain supplied at call time; no new numbering policy or uniqueness guarantee is introduced.
- Define charge choices/basis metadata and fee/ordinance calculations in citation_charges; compose charge/deposit edits through three lazy pricing/date/DOM inputs. Preserve multi-versus-single-section reset semantics, retained correction basis, dollar/cent units and pricing/UI order.
- Add independent calendar/number/currency/basis/retention tests and guards; update ownership, source/test indexes and roadmap. Court/deposits is 239 lines smaller; readiness/notifications/source freezing remain there. Writer retains five cyclic modules and Reports acyclic; retain R63/build 64 and formats.

### Document printing and delivery boundaries

- Separate fixed-frame print-job/filename preparation through eight lazy inputs and helper/archive/PDF/email coordination through 20 explicit native/UI/receipt/storage inputs. Keep original four-copy/deposit/mandatory-appearance checks, fixed print sizing and frame cleanup.
- Preserve all nine moved and remaining court function bodies apart from dependency access: archived-byte identity/reuse, labeled reconstruction confirmation, snapshot-bound filing, receipt deduplication, local outbox and counter/save/refresh ordering. Helper trust and immutable original authority remain unchanged.
- Add independent packet/frame/archive/email/filing/failure tests and guards; update ownership, source/test indexes and roadmap. Court/deposits is 328 lines smaller and loses direct screen/shell imports; Writer retains five cyclic modules and Reports acyclic. Retain R63/build 64 and stored formats.

### Citation drafts, visit recording and working papers

- Finish separating issuance: citation_drafts owns preparation/recovery guards through 11 lazy inputs, visit_recording owns visit append/projection through five, and working_papers owns capture through four with direct unfinished-work/filing presentation. Move finalization dispatch into record_actions through its unchanged correction/publication delegates. Retire issuance_and_corrections without forwarding exports.
- Preserve all eleven moved and four retained action bodies, citation/visit identity, source/inspection/charge metadata, dispatch/save/deposit order and typed/cleared/walk/recipient capture semantics. Preparation and visit recording do not gain helper/publication authority or stronger persistence acknowledgement.
- Add independent draft/capture/visit/dispatch tests and stricter dependency guards. Writer narrows from six cyclic modules to five; Reports stays acyclic. Update ownership, source/test indexes and roadmap; retain R63/build 64 and stored formats.

### Inspection history, correction UI and record actions

- Separate live legacy/item-lineage history and historical capability predicates, with correction-history overlays through one lazy patch input. Separate correction/record-action presentation through three lazy inputs and retained record-action requests through five.
- Preserve all 13 moved function bodies and the capability predicate, historical cutoffs, currency units/markup, record identity, exact retained-request retries and original confirmation/render/message order. Helper confirmation and immutable receipt authority remain unchanged.
- Add independent retained-retry, refusal, UI locking/escaping and lineage/history tests and guards; update ownership, source/test indexes and roadmap. Issuance is 505 lines smaller; Writer remains six cyclic modules and Reports acyclic. Retain R63/build 64 and stored formats.

### Recovery UI and document-history presentation

- Complete the recovery split: recovery_ui owns working controls, save-and-continue, backup file selection and status/modal presentation through 11 lazy inputs. Move catalog-form persistence to its one-input owner and define catalog keys there directly; retire draft_recovery without forwarding exports.
- Move read-only document history and revision-print notes from issuance into record_history through one date-format input. Preserve all ten moved functions, markup, error/guard/dispatch order and stored identities; record actions and inspection-history calculations keep their existing authority.
- Add independent control/picker/navigation/catalog/history/escaping tests and stricter import/cycle guards. Writer narrows from seven cyclic modules to six; Reports stays acyclic. Update current ownership, source/test indexes and roadmap; retain R63/build 64 and stored formats.

### Worksheet workflow boundary

- Separate worksheet source/readiness queries and reopen/restore/discard transitions through eight lazy source/date/continuing-item/deadline/save/UI inputs. Define date-change and cleaned-visit operations directly in the same owner. Keep original carried/withdrawn/outcome/date/deadline rules and retained previous-draft semantics.
- Preserve all seven moved and remaining recovery function bodies apart from dependency access, including save/render/message order. This does not change save acknowledgement or publication/helper authority.
- Add independent worksheet/date/clone/transition/refusal tests and guards; update ownership, source/test indexes and roadmap. Recovery is 156 lines smaller; Writer retains its seven-module component and Reports stays acyclic. Retain R63/build 64 and stored formats.

### Individual-case recovery boundary

- Separate backup listing/selection, shared comparison, validation and individual-case/import restoration through 18 lazy UI/shared/storage/recovery inputs. Define the shared-conflict predicate directly for recovery UI. Keep original stale-selection checkpoints, pre-replacement backup/confirmation, storage acknowledgement and restoration order.
- Preserve all seven moved and remaining recovery function bodies apart from dependency access. Retain native single-transaction pending/draft writes and fallback rollback/refusal semantics; no broader asynchronous atomicity or trust guarantee is introduced.
- Add independent validation/conflict/stale-selection/storage/rollback tests and guards; update ownership, source/test indexes and roadmap. Recovery is 277 lines smaller; Writer retains its seven-module component and Reports stays acyclic. Retain R63/build 64 and stored formats.

### Automatic recovery backup boundary

- Separate recovery workspace/case identities, case/import snapshots, helper writes and latest-state backup scheduling through ten lazy storage/identity/snapshot/helper/status/timer inputs. Keep original startup identity initialization, keys, 700 ms debounce, signatures, retry and serialized latest-state behavior.
- Preserve all seven moved and remaining recovery function bodies apart from dependency access. Recovery status/dialogs and individual-case restore remain UI-owned; no new deep-clone, concurrent-direct-call or durable-queue guarantee is introduced.
- Add independent storage/snapshot/retry/scheduling tests and guards; update ownership, source/test indexes and roadmap. Recovery is 168 lines smaller; Writer retains its seven-module component and Reports stays acyclic. Retain R63/build 64 and all stored formats.

### Workspace backup coordination

- Separate whole-workspace backup download/restore through 11 lazy capture, date, integrity, storage and UI inputs. Keep the native file picker in recovery UI and preserve backup versions 1/2, validation, retained work/attempt/checkpoint/pending data and storage/integrity/projection/save order.
- Add independent refusal and persistence-order coverage; update version-consumer validation to its defining owner without changing format identity. Module loading/construction performs no work. This is not a new atomic restore guarantee.
- Update ownership, source/test indexes and roadmap. Recovery is 109 lines smaller; Writer retains its seven-module component and Reports stays acyclic. R63/build 64 and stored formats remain unchanged.

### Case records and load/rollback boundary

- Separate seven live replay/projection/checkpoint/export/merge operations into case_records with direct defining exports; compose case-file load and shared merge through five lazy integrity/UI/save adapters. Module loading and construction perform no startup or storage work.
- Preserve all nine original bodies, identity remapping, event/correction conflicts, proof-before-load, case-detail reconciliation, rollback and original sequence high-water behavior, projection and refresh/save ordering. Helper integrity authority is unchanged.
- Add independent failure/rollback tests and import guards; update ownership, development rules and indexes. Workspace shell is 199 lines smaller; Writer remains a seven-module cycle and Reports stays acyclic. Retain R63/build 64 and stored formats.

### Shared writes and case-save coordination boundaries

- Separate folder/helper write access through six lazy inputs, held-save retry through 12 inputs and case-save orchestration through 14 inputs. Keep helper verification/revision authority, native permission/write/close ordering and reporting summaries unchanged.
- Preserve all seven moved bodies, current-record retries, failed/new queue retention, serialization refusals, permission retries, verified response/later-edit handling and local save/summary order. Summary generation, merge/load validation and folder UI remain in their established owners.
- Add independent failure/order/interface tests and import guards; update ownership, development rules and indexes. case_files is 278 lines smaller; Writer remains a seven-module cycle and Reports stays acyclic. Retain R63/build 64 and stored formats.

### Device database and draft persistence boundaries

- Separate IndexedDB connection/read/write access through two lazy inputs and draft snapshot/save/restore coordination through ten inputs. Keep the database/store names, transaction completion, required-read failures and connection retirement behavior.
- Preserve all six moved bodies, startup restoration/lock ordering, generation-aware save chain, isolated write snapshots, backup timing and retained workspace/history/integrity restoration. Keep debounce/status presentation, folder/shared writes and helper validation in their existing owners.
- Add independent failure/concurrency tests and import guards; update ownership, development rules, inventory and indexes. Writer remains a seven-module cycle and Reports stays acyclic; retain R63/build 64 and stored formats.

### Correction preparation and workflow boundaries

- Separate correction comparisons, eligibility/type rules, checks, visit patches and retained snapshots through six lazy inputs; separate opening/issuing corrections through 18 scoped adapters. Preserve all nine original bodies apart from dependency/scroll adapter access.
- Retain item/case/revision lineage, historical authoring, recipient selection, stale-head/conflict and review guards, exact pending retry, shared confirmation before PDF/email and filing recovery. Helper/immutable receipt authority is unchanged.
- Remove court/deposit checks’ direct issuance/history import; add independent tests/import guards and update ownership, assessment and indexes. Writer remains a seven-module cycle and Reports stays acyclic. Retain R63/build 64 and stored formats.

### Publication preparation and continuation boundaries

- Separate lifecycle checks and publication snapshots through nine lazy inputs, and issuance/confirmation/PDF continuation through 17 inputs. Recovery backup/restore UI no longer owns publication.
- Preserve all five moved bodies and issuance guard behavior, original event/group/snapshot identity, pending retries without repreparation, pre-render-before-commit and file-after-confirmation order, partial PDF failures and navigation/focus behavior. Shared confirmation/helper/immutable receipt authority is unchanged.
- Add independent service/behavior tests and import guards; update ownership, assessment, inventory and indexes. Writer remains a seven-module cycle and Reports stays acyclic; retain R63/build 64 and stored formats.

### Record save confirmation boundary

- Isolate commitAmendment behind 11 lazy persistence/helper/projection/UI adapters, preserving its exact request, confirmation, failure and cleanup ordering. Publication, correction and recovery callers share the composed operation.
- Retain durable pending attempts before helper requests, idempotent lost-response retry, definitive rejection handling, later local edits and shared group/correction identity. Helper validation and immutable PDF authority are unchanged.
- Add independent failure/order/interface tests and import guards; update ownership, inventory and assessment. Writer remains a seven-module cycle and Reports stays acyclic. Retain R63/build 64 and stored formats.

### Citation workflow and item-selection boundaries

- Compose citation editing/readiness/review through 16 lazy inputs and item selection through two. Preserve all eight function bodies, private declaration order, messages and markup apart from explicit dependency access.
- Retain typed/committed charge phases, original correction deposits, manual/scheduled authority, mandatory-appearance hold, private wording/cache and item identities. Existing pricing, events, storage, publication and historical rendering keep their authority.
- Retire the emptied case_timeline module without a forwarding barrel and narrow the Writer cycle guard from eight to seven modules; Reports stays acyclic. Add independent boundary/behavior tests and update current ownership, assessment and indexes. Retain R63/build-64 and all stored/format identities; no packaging or deployment.

### Workspace task presentation boundary

- Separate workspace task generation through three lazy dependencies, preserving group order, count/list agreement, action links and existing record/artifact warnings. Delegate deposit completion to its unchanged citation calculation.
- Keep task generation read-only and observe replacement workspace references. Remove case_timeline's issuance dependency and app_screens' timeline dependency; Writer retains its eight-module component and Reports stays acyclic.
- Reduce case_timeline from 856 to 738 lines. Add independent tests/import guards and update ownership, assessment and indexes; retain R63/build-64, stored formats, existing assertions and publication authority.

### Deadline planning and assignment boundary

- Separate batch deadline planning, assignment and presentation into a seven-dependency owner, with direct spacing/selection and live-context queries. Preserve all nine bodies apart from explicit dependency access, including draft/selection guards, atomic planning and deadline limits.
- Keep event registration, later-edit-safe undo and durable workspace/save ordering in existing owners. No persistence, publication, historical format or rule changes.
- Reduce case_timeline from 1,073 to 856 lines; Writer retains its eight-module component and Reports stays acyclic. Add independent tests/import guards and update ownership, assessment and indexes; retain R63/build-64 and all stored identities.

### Writer handoff and readiness boundary

- Separate Writer readiness markers, Reports case opening and channel/URL handoff into a six-dependency owner. Preserve all four function bodies apart from explicit dependency access, including startup waits, local reconciliation, latest-request checks and channel reply guards.
- Keep locking/restoration, preflight, helper validation and file loading in their existing owners; channel initialization and readiness settlement remain at the original startup positions. No new constructor side effects or channel protocol changes.
- Reduce case_timeline from 1,178 to 1,073 lines and remove its workspace/screen imports plus case_files' timeline import. Writer still has an eight-module cyclic component; Reports stays acyclic. Add independent tests/guards and update ownership, assessment and indexes; keep R63/build-64 and all stored/format identities unchanged.

### Retained PDF artifact boundary

- Separate outbox listing/selection/printing and artifact-location refresh into a five-dependency PDF artifact service, with direct artifact-status/independence queries. Preserve all six function bodies apart from explicit dependency access.
- Retain synchronous popup creation, authenticated original-byte reads, selection capture, stale/context/identity guards, partial-failure reporting, verification batches and object-URL lifetimes. Transfer and publication authority remain in their existing owners.
- Reduce case_timeline from 1,360 to 1,178 lines, keep Writer's eight-module cycle and acyclic Reports, and add independent tests/import guards plus updated ownership, roadmap and indexes. Keep R63/build-64 and stored/format identities unchanged; no packaging or deployment.

### Shared inspection facts

- Move existing date/time parsing to calendar and inspection identity, date-source and reuse queries to an independent inspection_facts owner. Preserve all seven function bodies, frozen/correction precedence, blank times/dates and retained reuse evidence.
- Import the defining owners directly and narrow the Accela import interface from 28 to 21 UI/peer adapters. No forwarding barrel, new service factory, record or authority change; Writer retains its eight-module cycle and Reports remains acyclic.
- Add independent historical/live-state tests and dependency guards; update ownership, assessment and test/source indexes. Keep R63/build-64 and all stored/format identities unchanged; no packaging or deployment.

### Cohesive case activity service

- Extract personal reminders and read-only case timeline presentation into a six-dependency activity owner. Preserve all seven function bodies, live date/state behavior, reminder IDs/filtering/dismissal, event ordering, export arrays and manual email-draft behavior.
- Reduce case_timeline from 1,575 to 1,394 lines while keeping outbox/handoff/deadline/pricing responsibilities in place. Writer retains its eight-module cycle cap and Reports remains acyclic; no graph reduction is claimed for this cohesion increment.
- Add independent behavior/interface guards and update ownership, assessment, roadmap, tests and source inventory. Preserve R63/build-64, stored/format identities, historical references and all existing assertions; no packaging or deployment.

### Reinspection service boundary

- Compose worksheet/walkthrough and follow-up creation through named lazy dependencies. Preserve function bodies, live context/item guards, outcome/undo behavior, focus/save order, deadlines and historical observations.
- Reduce the Writer dependency cycle from nine to eight modules; keep Reports acyclic. Add independent boundary checks and retain all existing assertions and historical references.
- Update ownership, roadmap, test/source indexes and a remaining-maintainability assessment. Keep R63/build-64 and all record/format identities unchanged; no packaging or deployment.

### Catalog and shared-case preflight boundary

- Compose catalog review, shared-case preflight/conflict actions and guarded workspace updates through named lazy adapters. Preserve original function bodies, stale/acknowledgement guards, explicit wording adoption, storage/integrity authority and durable save/rollback order.
- Reduce the Writer dependency cycle from ten to nine modules; keep Reports acyclic. Add independent service checks and narrow dependency guards while retaining all existing assertions and historical references.
- Update ownership, roadmap, test and source indexes. Keep R63/build-64 and all record/format identities unchanged; no packaging or deployment.

### Reports boundaries and visual review

- Eliminate the five-module Reports dependency cycle through scoped, lazy service/screen/context constructors and explicit deposit adapters. Preserve verified data, function bodies, startup/listener order, cancellation, views, exports, maps and print behavior. Writer retains its ten-module cycle cap.
- Add independent boundary checks and keep existing report assertions through scoped private-diagnostic loaders. Narrow cycle/import guards and update ownership, test and source indexes.
- Review the documented PNG differences and preserve media-specific failure artifacts; exact image comparison remains strict and native/staff acceptance remains separate. No print/style/reference, release identity, packaging or deployment changes.

### Writer import-service boundary

- Compose the complete Accela import workflow through named lazy UI/peer dependencies. Preserve parser/status rules, workbook/SQL paths, shared-record confirmation, stale-result and selection guards, cancellation, save/state order and original function bodies.
- Reduce the retained Writer cycle from 11 to 10 modules; Reports remains 5. Add independent import boundary checks, narrow dependency/lint guards and retain existing import assertions and historical references. Production browser diagnostics use the composed service.
- Update ownership, cleanup roadmap, test index and source inventory. Keep R63/build-64 and all record/format identities unchanged; no packaging or deployment.

### Screen-shell/CSS cleanup

- Complete owner-authorized consolidation Phase 8: establish a current Writer/Reports screen-shell reference from verified source, recording provenance and replacing historical per-release CSS reversal bookkeeping. Preserve every historical print/document reference and approved print stylesheet.
- Remove 31 unused screen class families and the obsolete toast spinner animation. Retain live case-view/queue-primary styles missed by the old split-literal text scan; preserve surviving selector/declaration/cascade contracts and add runtime class checks.
- Add synthetic DOM capture and before/after style, geometry and pixel comparison, including forced colors; update review/reference guidance and test/source indexes. No intentional visual redesign, release/format bump, authority change, packaging or deployment.

### Document editor service

- Compose editor rendering/actions through named lazy UI/peer dependencies. Preserve original function/listener bodies, markup, first-service copy-listener order, synchronous routing, focus and save scheduling; core exports actual instance functions and retains existing disclosure-test mutability.
- Reduce the retained Writer cycle from 12 to 11 modules and narrow dependency guards; Reports remains 5. Add independent editor checks and adapt the browser’s private readiness lookup without changing assertions. Existing diagnostic hooks, editor/disclosure/event tests and historical print references are retained.
- Update ownership, cleanup roadmap, source inventory and test index. R63/build-64, authored/storage identities, helper authorization, integrity/publication rules and acceptance holds remain unchanged.

### Pagination and feature ownership

- Isolate physical pagination behind page-size, snow and history services. Move follow-up document creation to reinspection and sheet/overlay/dialog refresh to editor_screens, with direct imports from their defining owners. Preserve all nine function bodies, focus/save order, historical print allowance and layout behavior.
- Reduce the retained Writer cycle from 13 to 12 modules and narrow dependency guards; Reports remains 5. Add independent controlled-layout tests and retain the disclosure audit’s mutable pagination binding, existing private diagnostic hook and every historical/functional/print assertion.
- Update ownership, cleanup roadmap, source inventory and test index. R63/build-64, authored/storage identities, helper authorization, integrity/publication rules and acceptance holds remain unchanged.

### Scoped Writer view contexts

- Construct saved-work, Workspace queue and language-discovery contexts through separate named lazy interfaces. Core exports their actual instance builders; preserve context field order, callback identities and call-time workspace references without a universal registry.
- Reduce the retained Writer cycle from 14 to 13 modules and narrow dependency/global guards; Reports remains 5. Add standalone context tests for replaced references and retained presentation warnings, keeping all existing saved-work, exit, language, functional, event and print assertions.
- Update ownership, cleanup roadmap, source inventory and test index. R63/build-64, authored/storage identities, integrity/storage/exit/catalog authority and acceptance holds remain unchanged.

### Document renderer boundary

- Compose notice/document/citation rendering through named lazy dependencies, removing UI and live-query imports from document_render. Core exports the actual instance functions; existing consumers import them there. Preserve all seven template bodies, authored markup and fixed-print/pagination/publication ownership.
- Reduce the retained Writer cycle from 15 to 14 modules, keep Reports at 5, and narrow import/global guards. Add independent renderer checks; retain private diagnostic bindings through the existing test-only hook and preserve all property, historical, functional and print assertions.
- Update ownership, cleanup roadmap, source inventory and test index. R63/build-64 and authored/storage identities, court wording, integrity rules and acceptance holds remain unchanged.

### Remaining Writer feature-factory boundaries

- Compose administrator tools, address preview/acceptance and new-document actions through named lazy UI/peer dependencies, retaining original initialization and click-listener order. The renderer obtains the unchanged historical affected-item predicate from the new-document service; the fixture factory receives explicit callbacks only under its existing test-build flag.
- Reduce the retained Writer cycle from 19 to 15 modules and narrow dependency guards; Reports remains 5. Add independent tests for stale address responses, explicit acceptance, administrator receipt bindings, historical selection, live visit replacement and test-only composition; preserve all existing functional, service, event and print assertions.
- Update ownership, cleanup roadmap, source inventory and test index. R63/build-64 and authored/storage identities, helper authorization, integrity/publication boundaries and acceptance holds remain unchanged.

### Scoped Writer service dependencies

- Replace UI/core back-imports in navigation, language actions, citation pricing, deposit completion, initial citations and snow-case handling with explicitly composed lazy interfaces. Preserve calculation/action bodies, initialization order, existing listener phases, readiness/save guards and synchronous user actions.
- Reduce the retained Writer cycle from 25 to 19 modules and narrow the import/cycle guard; Reports remains at 5. Add independent service/composition tests covering delayed readiness, failed saves, stale navigation, changes during saving and citation guards; retain the historical functional, print and registration assertions.
- Update ownership, cleanup status, test index and source inventory. R63/build-64 identity, authoring/storage formats and acceptance holds remain unchanged.

### Record rules separated from UI/storage

- Extract deterministic legacy migration, record shape/identity/correction-history checks, case merge/name rules, event replay, item carry-forward and summary derivation into four independent record owners. Callers import the defining owners directly; live loading, rollback, integrity verification, workspace mutation and I/O remain in their adapters.
- Summaries receive explicit roster/library/case facts and cache metadata. Shared source resolution preserves frozen/correction precedence and legacy snow fallback; the existing direct classifier API retains its static catalog default. Historical authoring, correction rules, record IDs, report fields and browser schema-4/helper schema-5 migration boundaries are unchanged.
- Standalone tests exercise the calculations with clock/randomness disabled and frozen inputs; import/lint guards prevent new UI/storage coupling. The independent helper projection, full corpus/captured-flow parity, event registration checkpoints and frozen print references are retained. Ownership docs and cleanup status are updated; R63/build-64 identity and acceptance holds are unchanged.

### Feature-owned event handlers

- Move the 60 core document/window handlers into 14 feature event owners, preserving explicit registration positions, capture phases, original condition order and document snapshots. Cross-feature action bodies have scoped interfaces; construction does not access later service/state declarations. Synchronous permission and other user-action calls remain synchronous.
- Register each feature listener once per target/key, with retries after a failed registration. Tests cover registration order/state checkpoints, inert and lazy interfaces, repeated registration, exclusive routing, capture cancellation, synchronous permissions and preserved typing focus/caret. Existing historical assertions and print references are unchanged.
- app_core drops from 3,049 to 1,249 lines. Event owners import only foundations and the registration helper, without growing the Writer/Reports dependency cycles. Ownership docs, cleanup roadmap, test index and source inventory are updated. Current R63/build-64 identity and authored/storage formats are unchanged; no release package or deployment is included.

### Module cleanup: shared foundations

- Extract document metadata, explicit authoring/item rules, live workspace queries, presentation formatting, calendar arithmetic, mailing facts and record-value helpers into seven independent owners. Callers import those owners directly. Service composition, workspace initialization and global listener/startup order stay in app_core; no persisted or installed names change.
- Reviewed-library updates no longer import startup; the largest maintained Writer import cycle drops from 26 modules to 25. A static dependency inventory and foundation-layer/cycle checks guard against renewed coupling. No-DOM tests cover live restored arrays, frozen/correction precedence and historical format cutoffs; existing output and test references are unchanged.
- Schema validation reads its new document_types owner. Code map and cleanup roadmap describe the remaining feature-listener, event-rule and Writer/Reports cycle work. Release identity, approved wording/styles, screen-shell references and City acceptance are unchanged.

## 2026-10-24 R63 — Release package

First release package since R61 (helper 2026.10.24.64, build 64; authoring 16, case schema 5, summary 6, backup 2). It contains the R62 Development 3 changes below the R63 sections (the R62 label was a development identity and was never packaged) and the following work, merged through PRs #35–#44. Published against the retained R61 deployment manifest. City, native, staff, legal and seasonal acceptance remain open; packaging is not deployment approval.

### Free-plan merge policy

- The owner chose to keep the private repository on GitHub's free plan, where branch rules are not enforced. DEVELOPMENT-STANDARD.md now records that decision and the merge policy followed by hand (pull requests only, both checks green on the current head and current main, owner approval, main checked after merge); the enforced-rule settings are kept for a future plan change. Documentation only.

### Post-consolidation corrections

- Writer protects retained private work until startup restoration finishes. Editable routes wait behind a restoration screen; early saves are refused. Failed required storage reads show reload/retry guidance instead of being treated as empty data. Internal held-write recovery saves only after drafts are read. Production-browser coverage uses real IndexedDB, delayed startup, navigation, read failure and retry.
- Shared views now accept all eleven supported Reports IDs, including Overridden deposits and Document actions, with frontend/helper contract coverage and existing invalid-ID/immutability checks retained.
- Build/synchronization validate canonical release names, actual matching calendar dates and independent positive version counters. Packaging requires the last approved published deployment manifest (or an explicit genuinely first-publication declaration), refuses identity reuse for changed content/protocol metadata and requires increasing release/helper counters without rollback; installer trust is unchanged.
- PR template, pinned read-only full-gate CI, safe PR-format checks, recorded Git/content/toolchain provenance and the development/release standard are added. GitHub main-branch protection requires administrator setup; integration inspection was denied (403), so server-side settings are not claimed applied.
- Generic entry points and implemented prompts reflect merged development; historical authoring-15 safety confirmation is distinguished from current authoring-16 behavior. Existing acceptance decisions and all open holds are retained.
- Current R62/helper-build-63 identity, authored formats, storage versions, frozen print fixtures and installed names are unchanged. No release assignment, packaging, deployment or native/City acceptance is performed by this development change.

### Consolidation Phase 7

- Review: retain direct entry-point links to the R59–R61 reviews still in docs/developer. Clarify that the special-extension version table does not describe ordinary Extensions, and that the historical signer-after-table rule starts with the aligned authoring-12 layout. All manual editions regenerated together.
- Preserve three additional replaced paragraphs verbatim in the documentation release narrative (maintenance guidance, the certificate workaround release label and Best Interest format guidance).
- Documentation only; no code, test expectation or document output changed.
- The Program instruction manual folds its release appendices into the chapters they concern (fill-in details, ordinance display, citation copies, referral and compliance histories, extension layout, editor addresses, correction money display) and adds a concise Earlier document formats section in chapter 22. All 22 chapter anchors, the hidden-import-rows warning, the release identity and the acceptance statement are unchanged. Every edition was regenerated together.
- Staff guides drop release labels from current instructions. 01-ARCHITECTURE, 03-DOMAIN-RULES and 04-PITFALLS are reorganized by feature with short historical-formats notes; 03-DOMAIN-RULES now lists the current import table, including No Fee statuses, in its import section. 00-START-HERE links every developer document.
- Replaced text is retained verbatim in docs/history/DOCUMENTATION-RELEASE-NARRATIVE.md.

### Consolidation Phase 6

- Review: suite timeouts now terminate scenario descendants as well as their feature-suite parent. The 150-second deadline is unchanged; an integration check verifies that a timed-out scenario stops writing and that output/failure statuses are retained.
- Test organization only; no application code, assertion, expected value or message changed.
- Feature suites (`audit_feature_*.js`) group scenarios by feature; tests/fixtures/scenarios.cjs runs each scenario in its own process, so isolation is unchanged (audit_scenario_harness.js).
- Thirteen suites moved: seven import suites and two history/referral suites whole, and the R60/R61 development and review-fix suites split block by block into their feature homes (Accela import, extensions, histories and referrals, citation packets, editor screens, worksheet dates, corrections, language catalog). The same 902 assertions and 108 import checks run.
- Chromium classification follows local requires transitively (tools/suite_classes.py, audit_suite_classes.py); the classification of every existing suite is unchanged.
- tests/README.md is reorganized by feature and maps former suite names.

### Consolidation Phase 5

- Review: the R60 browser fixture waits for Writer startup restoration before injecting case data. This prevents a late startup repaint from replacing the corrective-detail dialog's focus target; the Escape-focus assertion and its deadline are unchanged. The race also reproduces on the pre-Phase-5 bundle.
- Mechanical module realignment; no function body, initializer, listener registration or document output changed.
- New accela_import.js holds the whole Accela import path (from app_core.js, reinspection_walkthrough.js and inspection_import.js); reinspection_walkthrough.js is now reinspection.js (worksheet, checks and walkthrough); inspection_import.js is now editor_screens.js (document editor); new app_screens.js holds render, the shared modals and the case list.
- The Reports bundle is byte-identical; the Writer bundle has the same 439 function bodies, the same 140 executable top-level statements in the same order and the same 217 declarators.

### Consolidation Phase 4

- Consolidation only; no document output, user-visible message or helper rule changed.
- One live referred-case predicate, `isReferredCase(caseId)`, replaces ten equivalent checks with three spellings. The correction check keeps its source-document exclusion; Reports status and the workspace's "ever referred" flag are separate rules and unchanged (audit_referred_case.js).
- Tests that mean "the current format" read a pinned per-family authoring table (tests/fixtures/authoring_expectations.cjs) checked against version.json; historical literals stay.
- Production-only suites recognise a test bundle from its content and stop with one clear message (audit_production_build_guard.js).

### Import status validation fix

- Fix (pre-existing): an Accela status of `constructor` or `__proto__` (any case) was treated as having a document rule, so the row was importable and could be auto-selected. Import rules now read only their own entries, and such a row is listed greyed with "has no document rule", like any unknown status.
- Fix (pre-existing): a report case number spelled like an inherited object property (`constructor`, `__proto__`, `toString`, …) failed the import with an internal TypeError. Cases are now grouped by their own text.
- Applies to both the uploaded report and the SQL lookup; covered by audit_status_own_property.js. Release identity, authoring and storage versions unchanged.

### Consolidation Phase 3

- Review: initial and corrected citation PDF artifacts wait for print fonts and verify every required fee/language-access paragraph in extracted PDF text. This closes an unasserted capture gap; the cause of the earlier reported PDF difference remains unconfirmed. Production rendering is unchanged. The browser workflow explicitly foregrounds Reports when returning from Writer and checks navigation readiness without extending its deadline. Escape focus restoration uses a bounded wait for the asynchronous dialog close event, retaining the original focus assertion.

- Dead code removed with reachability evidence; no user-visible behavior, document output or helper rule changed.
- Obsolete Accela status table `ACC_STATUS`, the one-argument `accStatusEligible` branch and the unreachable Pending explanation removed; eligibility is `statusRule(type, status)`.
- Unreachable "already used to generate a document" import blocker (`plan.used`) removed: a used inspection is never an import candidate. The hidden-row message, helper reuse validation and unfinished-work check are unchanged.
- Nine module-internal exports made private; unused `rememberUI` parameter removed.
- Unused screen CSS inventoried as candidates only (docs/developer/CSS-CANDIDATES.md); embedded and frozen stylesheets unchanged.
- The division Word templates moved byte-for-byte from tests/fixtures/reference/new-documents/ to docs/history/division-templates/.

### Consolidation Phase 2

- Review fixes: failed browser preflight invalidates prior regression evidence; nested preflight diagnostics are read-only. Timer teardown preserves the native timeout receiver, with automated completion/failure checks. Projection captures reject non-UTF-8 text and boolean format versions.

- Verification only; no application behavior, document output or helper rule changed.
- JS suites finish when their work completes: remaining long UI timers run immediately after completion instead of being waited for (tests/fixtures/settle_ui_timers.cjs).
- The gate captures the seven Writer projection flows while they run and audit_case_projection.py reuses those run-bound captures instead of re-running the flows.
- Optional fast development tier (`DW_FAST=1`): skips measured performance suites and uses one projection seed; labelled fast, never release evidence, refused by packaging.
- Packaging refuses missing gate proof (a fast or interrupted run) or missing print compatibility evidence with a message instead of a traceback.

### Consolidation Phase 1

- The screen frame escapes its plain-text title and breadcrumb once; imported addresses on the case-actions screen are no longer inserted as markup, and no breadcrumb is escaped twice.
- The install guide's Get-FileHash command names the packaged deploy ZIP (the packager's file-name rule is shared with the build).
- Release identity unchanged (R62); assigned when a deploy package is requested.

## 2026-10-23 R62 — Development 3 (development)

- Import rules add Reinspection No Fee Extension Processing and No Fee No Occupancy. Scheduled, Pending, Completed, Inspection, No Violation, Reinspection and No Fee Reinspection results, Initial Inspection No Entry, Assist, undated rows and inspections already used on the case are hidden; other pairs are listed greyed with their reason.
- Authoring-16 Best Interest Extensions cover every uncorrected item, take the worksheet's Next due date like a normal Extension and have no safety confirmation.
- Authoring-16 Vacancy Extensions cover every uncorrected item with no due date and keep only Scope and a review inspection at least seven days after mailing; the removed fields, conditions, transfer wording and signer are gone.
- Authoring-16 referral, referral-update and compliance documents print inspector notes under the violation, corrected items included, not in the history column.
- A referred case offers and allows only Update for Case Referral and Compliance Letter; the emergency / occupancy exception is removed.
- Helper build 63; case schema 5, summary 6 and backup 2 unchanged. City/native acceptance remains open.

## 2026-10-23 R61 — Development 2 (development)

- Authoring-15 referral/compliance histories retain item observations, notes and correction dates; compliance retains Abate values.
- Citation previews show all four copies by default and packet generation checks completeness.
- Correction reviews display monetary values using their recorded dollar/cent units.
- Best Interest Extensions use Reasons plus the retained safety confirmation, with no signer block; earlier formats remain unchanged.
- Current order language displays 27.05(2)(g)2 without changing its canonical charge identity.
- Helper build 62; case schema 5, summary 6 and backup 2 unchanged. City/native acceptance remains open.

## 2026-10-22 R60 — Workspace and item history (development)

- Workspace now owns prominent import/shared-search entry; the import rail destination is removed.
- Missing corrective-action details use an accessible application dialog with stale-context checks.
- Reinspection batch dates are visible beside item review, with eligibility validation and selected counts.
- Editors can show all four distinct citation copies; final packets retain all copies per charge.
- Editor mailing addresses flow below expanding headers without changing approved print geometry.
- Authoring-14 referrals show item-specific observations and Days Outstanding from first observation to correction, or latest observation while outstanding. Historical formats remain unchanged.
- Helper build 61; case schema 5, summary 6 and backup 2 unchanged. City/native/staff acceptance remains open.

## 2026-10-22 R59

Helper 2026.10.22.60, helperBuild 60; authoring 13, schema 5, summary 6 and backup 2 unchanged. Writer workflow and screen consistency. Inspection candidates show type, date, inspector and status, the selected one is highlighted, and a used inspection explains why it cannot be imported; the helper refuses a new document whose imported inspection is already recorded on the case. An item with several ordinance sections offers a select of those sections with no default, and the deposit fields fill from the configured schedule for the pricing date. A visit imported from a CA Reinspection is accepted. Warnings and errors clear after 15 seconds and stay in Message history. Violation Items opens the violation list; Review opens a dialog; Print preview is removed and Issue returns to Workspace with the issued case highlighted. The remove button no longer covers the due date's calendar button above 860px. Writer screens and the Reports chrome share one set of type sizes (generated and printed documents unchanged). Adds open acceptance items S59-1 to S59-6.

## 2026-10-22 R58

Helper 2026.10.22.59, helperBuild 59; authoring 13, schema 5, summary 6 and backup 2 unchanged. Desktop launch and safe exit (kpbunnow/madison-document-writer#29). Stage A: the Document Writer desktop icon starts the program without a console (pythonw launcher, hidden detached helper, reuse of a running compatible helper, Chrome/Edge app window in the existing profile, Windows dialogs for startup problems, rotating logs/launcher.log and --open-logs, application icon and favicon); Start Document Writer.bat remains the IT diagnostic launcher. Stage B: Exit Document Writer in Tools & settings saves device drafts, lists unresolved work from existing state, refuses during issuance, PDF filing or device-save failure, and calls the new authenticated POST /helper/shutdown, which refuses with reasons (409) while the helper runs another request, holds a lock or installs an update, and otherwise stops serving; open Writer and Reports windows show Document Writer has stopped. The launcher never stops a running helper. Fixes the R51 update suite that ran no tests (missing unittest entry point) and the email message that named the batch launcher. Adds open acceptance items L58-1 to L58-9. Review corrections: a changed verified update restarts the installed launcher in a fresh process; damaged required-file metadata shows the repair dialog; integrity anchoring counts as active work for Exit; exit preparation can be cancelled and re-reviews new work; an unknown PDF outbox status needs acknowledgment; stop notifications are scoped to the helper instance; a stopped Writer releases its workspace lock and Reports handoff. After upgrading from R57 or earlier, the desktop shortcut is migrated at the second start.

## 2026-10-22 R57

Helper 2026.10.22.58, helperBuild 58; authoring 13, schema 5, summary 6 and backup 2 unchanged. Usability follow-up merged in kpbunnow/madison-document-writer#26: Save actions are named by destination (Save draft & return to Workspace, Save case to shared folder, File issued PDF, Create recovery copy on this device); Workspace quick views with More views; Remove from this workspace never deletes the shared record; Recipients ends with Done; backups are grouped by device and workspace; Reports exports read Current report — CSV and Reports workbook — Excel. The editor has one readiness summary (Go to first required field, Open full checklist), selects notice items for a shared due date in their rows with Apply date to selected items, and new Best Interest/Vacancy Extensions mark Affected beside each due date; the Inspection section appears only when actionable. Search this workspace, Search shared case records and Find Accela inspection name their scopes; Open case in Writer and Back to Reports / Open Reports ↗; reinspection offers Review all items or One item at a time with a step indicator; narrow editor screens get a compact header and bottom task bar; Browse language, Select for this notice, Review catalog and a collapsed Administrator tools group. Fixes affected-item check links that pointed at no field and removal toasts shown after a refused removal. Adds open acceptance item S56B; a new release identity requires the release owner's authorization. Review corrections: an issued document without a linked shared folder offers Download workspace backup and Connect shared folder; views keep the search and inspector filter; Back to Reports restores the saved report in an open Reports tab and clears an intervening drill-down or saved view; print pagination ignores screen-only row controls; notice rows reflow at 320px; the export note and workbook About sheet state each sheet's scope; a late save repaint keeps focus in the field being typed.

## 2026-10-21 R56

Helper 2026.10.21.57, helperBuild 57, authoring 13; schema 5, summary 6 and backup 2 unchanged. Writer simplification requested by the division: the document's Preview mailing address button, the notice's Property record details parcel field, the Other initial inspection actions panel and the bottom Add violation item button are removed; one Recipients button opens copies, email and registered agent; Cite is offered only when the imported Accela status is Citation. A notice still requires a 12-digit parcel, now corrected in Accela and re-imported. New Best Interest and Vacancy Extensions (authoring 13) require a later due date for each affected item, entered in Items and due dates; Vacancy Extensions are always dated. Authoring-12 and earlier documents are unchanged. Adds acceptance item S56 and extends P7.


## 2026-10-21 R55

Helper 2026.10.21.56, helperBuild 56; authoring 12, schema 5, summary 6 and backup 2 unchanged. Verification binds all deployment inputs and generated helper/release files; packaging checks staged bytes and an explicit source inventory, excluding local credentials/environments/operational data. Reconciles current import rules and security guidance, regenerates all manual editions, preserves fixture ownership and consolidation provenance. Carries the consolidation refactors, approved-language extraction and central helper route guards. City acceptance and legal holds remain open.

Snow citation fields (snowfall date, inches, condition, photographed) keep keyboard focus when the editor repaints in the background, for example when shared citation history finishes loading; previously focus fell to the page and further typing was lost. This was the cause of the intermittent browser_r34 failure.

Post-PR #16 corrections (identity retained; R55 had not been distributed): case, integrity and tool text is read and written as explicit UTF-8, so Unicode cases verify on Windows code pages; outbox transfer and direct filing share one per-name lock and never replace an existing PDF; packaging verifies and archives exactly the approved staged files; the manual builder stages and validates all editions before replacing them together, and each edition carries a source digest. Adds acceptance item C10. No format version changes.

Post-PR #19 correction: one summary with a non-text `sourceFile` (or a case file that is not a case record) is excluded as unreadable instead of failing the whole Reports index with HTTP 500; healthy summaries remain available. No format version changes.

Post-PR #18 correction: Reports summary validation distinguishes JSON booleans from numbers on save and read (a withdrawn notice's `noticeActive: false` altered to `0` was accepted and counted as active). No format version changes.

Post-PR #17 corrections (identity retained): Reports uses a cached summary only when its reported facts equal the helper's projection of the verified case; a summary changed on its own (owner, status, dates, documents, violations, citations) is excluded and explained with the rebuild step, and the helper refuses to write one. Adds helper/case_projection.py and its generated projection_tables.json to the deployment. Policy scripts read and write UTF-8 explicitly. No format version changes.

Staff quick guides and the program manual (Markdown, HTML, PDF, Word) no longer name files that do not ship (R49/R51-ACCEPTANCE-RECORD.md, R50_Program_Instruction_Manual.pdf) or tell staff to confirm an R50/R51 build; the manual's compatibility paragraph states authoring 12 with the rollback caution. The install guide states authoring 12. No program change.

## 2026-10-20 R54

Helper 2026.10.20.55, helperBuild 55, authoring 12. Newly authored Best Interest and Vacancy Extensions use the regular Extension's layout, items table, continuation pages, footer and copy handling, with unchanged approved language and the supervisory signer after the table. Conditional vacancy items show "Conditional — see conditions above" without changing stored repair dates; editing the shared table clears supervisory review. The regular Extension, authoring-11 and earlier documents and their corrections keep their existing output. Case schema 5, summary 6 and backup 2 are unchanged. Adds acceptance item P7 (native side-by-side extension printing).

## 2026-10-19 R53

Update recovery (signing-era detection, stale-file message, prepare_deployment.py, diagnostics, bounded link checks); documents follow the Accela inspection type and status, replacing Choose next action; group due dates on reinspection worksheets with Undo; top-of-page warnings clear after 15 seconds into Message history.

## 2026-10-18 R52

Removed release signing (key lost; option 3). Updates are checked against runtime-manifest.json for exact files, sizes, SHA-256 and no downgrade; deployment-folder permissions guard against deliberate tampering. Fixed the date-dependent document comparison. Install guide, manual and developer docs updated; stale and duplicate guide sections removed. Signing-era (R50/R51) installs need a fresh first installation.

## 2026-10-18 R51

Trusted local launcher handoff precedes shared sibling imports. Builds and tests read maintained folders directly; generated output stays under build/. Explicit helperBuild migration, stable manual routes, descriptive module names, browser preflight and font-independent authored-content/layout checks retain existing document behavior and all City holds.


## Orders archive compatibility and verification details

- Recognize the established top-level Orders archive as data, leaving existing order PDFs, Word files and metadata untouched. Its contents are not enumerated or installed.
- Keep verification of all program files and vendor dependencies; an Orders directory nested inside vendor receives no exemption.
- Show grouped missing/extra locations and the changed file name on refusal instead of hiding the underlying reason.
- Add first/repeated installation tests with an existing archive, retained local work and a nested-code refusal.

## 2026-10-17 R50 startup correction

- Prevent launcher imports from creating unsigned Python caches before verifying the signed deployment. Both Windows Python command paths use bytecode suppression; the Python entry point also suppresses cache writes before sibling imports.
- Add a regression that fails on the delivered 16 October launcher and exercises first and repeated installs with default Python settings, signed inventory, retained local settings and unfinished-work sentinels.
- Retain exact file-inventory, signature, hash and downgrade checks. Use a clean complete deployment to avoid caches left by an earlier failed extraction.
- Existing R50 manual remains applicable; the generated installation guide includes the correction and recovery steps.

## R50

Signed updates, private helper sessions, renderer/CSP containment, trusted connections, error/dead-code cleanup, direct modules, repository simplification, current manual and corrected inspection-result eligibility.

## R49

Bounded read-only reporting concurrency, production-readiness record and complete operating manual.

## R48

Report navigation, filters, coverage, exports and measured responsiveness.

## R47

Approved-language discovery, separate administration and private-edit retention.

## R46

Focused reinspection walk-through, progress, Undo and action choices.

## R45

Inspection choice, draft continuation and delayed-result isolation.

## R44

Saved-work and connection tools.

## R43

Compact charge completion and citation readiness.

## R42

Task-based document editing.

## R41

Workspace prioritization and next actions.

## R40

Integrity, migration/anchor, original-PDF and installation safeguards.

## R39

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R38

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R37

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R36

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R35

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R34

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R33

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R32

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R31

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R30

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R29

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R28

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R27

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R26

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R25

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R24

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R23

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R22

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R21

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R20

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R19

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R18

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R17

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R16

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R15

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R14

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R13

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R12

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R11

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R10

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R9

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R8

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R7

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R6

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R5

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R4

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R3

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R2

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.

## R1

Retained historical document, workflow, import, policy and reliability development; consult version-controlled history for implementation details.
