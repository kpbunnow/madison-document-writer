# Recovery drill (December 5, 2026)

Item 8 of the December 5 remaining-improvements backlog, recovery half: an isolated end-to-end restore of each
supported backup and recovery form and of retained issued artifacts. This is development evidence on synthetic data
on a Linux development container. It is not native Windows, SMB, City or legal acceptance, and it is not a measurement
of the City's own backup product.

## How to run it

```
python tools/recovery_drill.py [--cases N] [--browser] [--out PATH]
```

The record goes to `build/recovery-drill/recovery-drill.json` by default (ignored by Git). `--browser` needs a
production build (`python tools/build.py`) and also runs `tests/windows/browser_recovery.cjs --portable`.
`tests/unit/audit_recovery_drill.py` runs the helper drill on three cases in every gate.

## Isolation

The drill creates one private temporary directory and puts everything inside it:

- a disposable shared folder;
- a disposable IT-protected anchor folder;
- a disposable helper installation (its `share.txt`, integrity settings and recovery-copy folder).

It replaces the helper's module settings for the run and puts them back afterwards. `DW_CASE_DIR` is cleared for the
run and then restored. Any path that resolves outside the temporary directory stops the drill. Nothing reads or writes
a configured share, the installed helper folders, or the integrity settings next to the helper. The records are the
synthetic issued case that the Windows recovery suites use (a notice and an initial citation, with non-ASCII owner
text), plus N−1 synthetic volume cases. PDF originals come from a deterministic synthetic renderer. The real Chromium
PDF path is covered by the PDF suites.

## What it produces before restoring

1. The issued case is saved through `case_store.save_case`, followed by a retained note.
2. The notice's PDF original is filed through the real operation receipt (`artifact_store.file_operation`).
3. The folder is anchored to the IT folder (`integrity_anchors.anchor_daily`).
4. **Earlier backup:** a whole-folder copy is taken, along with a copy of the IT anchor folder.
5. More work follows: the citation's PDF original is filed, a note is added after the backup, and the folder is
   anchored again.
6. **Current backup:** a second whole-folder copy is taken.
7. The bytes that **Download case record** saves are kept.
8. A private helper recovery copy is written through `draft_backups.backup_write`.

## Results

16 helper checks and 7 browser checks passed. The browser checks ran with Chromium 159.0.8154.6.

| Form                                         | What was checked                                                                                                                                                                                                         | Result                                                                                                                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Current whole-folder backup                  | The restore is byte-identical to the backup. Every case verifies and is anchored against the IT folder. The case ID, number, event IDs and frozen versions (SHA-256 of each issued snapshot's canonical JSON) are unchanged. | Passed                                                                                                                                       |
| Retained PDF originals                       | Each original's SHA-256 equals its receipt's hash and the receipt's embedded bytes. The receipt binds the print-source hash and the frozen version.                                                                      | Passed for both originals                                                                                                                    |
| Exact PDF filing retry after the restore     | Filing the same operations again replays the receipts.                                                                                                                                                                   | Same bytes; the renderer was not called                                                                                                      |
| Exact held-save retry after the restore      | The browser's held save (same revision, base case and event) is sent again.                                                                                                                                              | `alreadyCommitted`; the event list is unchanged, with no duplicate                                                                           |
| Earlier whole-folder backup                  | The folder restored over the current IT anchor.                                                                                                                                                                          | Refused: "This record was changed outside the program". The reporting index reports "Retained integrity evidence could not be verified"      |
| Earlier backup, with the anchor folder also rolled back | The same earlier folder, verified against an anchor folder restored to the same moment.                                                                                                                      | **Verifies as current.** See finding 1                                                                                                       |
| PDF filing after the earlier restore         | The shared receipt is gone, but this device still holds its own copy of the receipt.                                                                                                                                     | Refused: "Shared PDF operation receipt is missing; administrator review required". No new original is rendered                               |
| Changed case in a restored folder            | One owner field is edited outside the program.                                                                                                                                                                           | Refused and named: "This record was changed outside the program" (case details)                                                              |
| Changed PDF original in a restored folder    | The archived bytes are altered.                                                                                                                                                                                          | Refused: "Archived PDF changed; original was not overwritten"                                                                                |
| Download case record                         | The downloaded bytes are verified on their own.                                                                                                                                                                          | Valid; identities unchanged                                                                                                                  |
| Recover an unfinished case (helper copy)     | The helper lists the copy and reads it back.                                                                                                                                                                             | Exact; a changed copy is refused with "Draft backup checksum does not match"                                                                 |
| Download and restore a workspace backup      | `browser_recovery.cjs`: a backup is restored into a new empty browser profile, and the browser is then killed.                                                                                                           | Passed; unfinished wording, notes, import, walk and held saves are intact                                                                    |
| Device crash recovery                        | `browser_recovery.cjs`: committed work survives a browser kill, an uncommitted IndexedDB write rolls back, work is kept until an explicit clear, a failed required read blocks editing, and held saves reconnect without duplicates. | Passed (six checks)                                                                                                                          |
| Program update rollback                      | Not repeated here. `tests/windows/interruption_recovery.py` forces the install journal and file phases.                                                                                                                 | Covered elsewhere                                                                                                                            |

## Recovery time

Timings are milliseconds from single runs on this container, measured on local disk; small values vary run to run. They are not a service-level commitment. A City
share over SMB will be slower.

| Step                                                         | 25 cases | 200 cases | 1,000 cases |
| ------------------------------------------------------------ | -------: | --------: | ----------: |
| Copy the whole shared folder back                            |      9.3 |      13.8 |        38.8 |
| Verify every case against the IT anchor                      |     12.2 |      94.1 |       497.4 |
| Exact held-save retry                                        |      4.4 |       9.1 |        33.3 |
| Verify a downloaded case record                              |      0.5 |       0.6 |         1.0 |
| Read a helper recovery copy                                  |      0.2 |       0.2 |         0.3 |
| Restore a workspace backup in the page (`restoreWorkspaceBackup`) |        — |        44 |           — |

The whole browser part, including seven Chromium launches and two helper starts, took 7.9 s. Its longest single
scenario took 1.35 s: downloading a workspace backup, restoring it into a new profile, then crashing and reopening.

## Recoverable-data window

- **Whole-folder backup.** The drill lost exactly the work done after the backup was taken: the note event
  `drill_after_backup` and the citation's PDF original. The window equals the City's backup interval for the share.
  The program does not shorten it.
- **This device.** Unfinished work reaches the device database 1.5 s after the last edit
  (`draft_save_controls.scheduleDraftSave`). The helper recovery copy is written 0.7 s after that save
  (`automatic_recovery.scheduleRecoveryBackup`). The suite checks both delays against the source. Both copies are on
  the same computer, so losing that computer loses both. Only a downloaded workspace backup, or records already issued
  to the share, survive a lost computer.

## Findings

1. **A stale restore is visible only while the IT anchor folder is intact.** Restoring an earlier share alone is
   refused, because the newer anchor receipt names a digest the older folder does not have. If the anchor folder is
   also rolled back to the same moment, the older folder verifies as current, and nothing in the program can detect
   the lost work. This is by design: the anchor folder is IT-protected and append-only. It does mean that the share and
   the anchor folder must never be restored together from the same backup set. This agrees with the existing rule in
   `DEPLOY.template.md` that restoring a stale whole-share backup is incident recovery. No code change is proposed.
2. **The stale-restore message names a missing file, not the cause.** Case verification reports "integrity metadata
   … No such file or directory: …/_integrity/<day>-<hash>.json". The reporting index reports "Retained integrity
   evidence could not be verified". Both refuse correctly. Neither tells the operator that the folder is older than the
   anchor. Changing the wording is a separate, reviewed change to operator text, so this drill makes no change.
3. **PDF filing after a stale restore needs an administrator.** This is intended. A device that still holds a receipt
   does not re-create the shared receipt. Rebaselining it is administrator recovery, and the refusal says so.

## Limits

- The data is synthetic and the folders are local and disposable. There is no SMB share, no Windows file
  semantics, no Outlook, and no City SQL.
- The whole-folder backups are file copies made by the drill. The City's backup product, its schedule and its retention
  are not exercised.
- The renderer is synthetic. The bytes and receipts are real program code.
- Program update rollback is covered by the Windows interruption suite. Native evidence comes only from the separately
  run Windows workflow.
