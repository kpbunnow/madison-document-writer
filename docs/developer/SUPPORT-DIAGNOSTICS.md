# Support diagnostics

**Copy diagnostics** gives IT a short text that describes the installation and the state of unsaved work. It contains
no case content.

- **Where.** Tools & settings → Saved work → Connection checks and technical details → Open connection checks.
- **What leaves the computer.** Nothing is sent anywhere. The text is copied only when the person presses Copy
  diagnostics, and it stays on the computer until they paste it somewhere.
- **Owner.** `app/modules/support_diagnostics.js` builds the text from an allowlist. It imports no other module, so it
  reads only the values `language_catalog_status.js` hands it.
- **If copying fails.** The panel and the work are unaffected. The text stays visible in the IT diagnostics box.

## Contents

| Field | Source | Bound |
| --- | --- | --- |
| `program` | Release label built into the page | 200 characters |
| `helper` | Helper version reported by the running helper, or `Unavailable` | 200 characters |
| `browser` | `Chrome` or `Edge` and the major version, otherwise `Other`. The rest of the user-agent string is left out | Fixed form |
| `checks` | The rows of the Connection and installation checks table | 200 characters per label and per value |
| `work.sharedSavesWaiting` | Number of shared case saves waiting on this device | Whole number up to 9,999 |
| `work.recordActionsAwaitingConfirmation` | Drafts holding an issuance or record change whose shared save is not yet confirmed | Whole number up to 9,999 |
| `work.pdfOutbox` | PDFs waiting in the helper's local outbox | Whole number up to 9,999 |
| `work.lastSharedSave` | Most recent shared case write in this browser session: `saved` or `not saved or not confirmed`, its time and its request size in bytes | Size up to 1 GB; a time that is not the program's own timestamp is dropped |

The whole text is about 1–2 KB.

## Never included

The following are never read by the owner, so they cannot be copied:

- case numbers, addresses, parcels and owner or recipient names and addresses;
- document text, legal narratives and document HTML;
- the case file name of the last save, and the text of any error;
- the shared folder, output folder and any other filesystem path;
- the session token, the bootstrap secret and any other credential or key.

`tests/unit/audit_support_diagnostics.js` plants synthetic values of each kind in every input and checks that none of
them reaches the copied text. It also checks the exact allowlist, the bounds, and that building the text changes
nothing. `audit_browser.js` checks the production panel.

## Reading it

| What IT sees | What it means | Supported next step |
| --- | --- | --- |
| `sharedSavesWaiting` above 0 and `Shared folder reachable: Unavailable` | Work is saved on this device but has not reached the shared folder | Reconnect the share, then open Saved work and use **Review and retry queued shared saves**. Nothing needs to be re-entered |
| `recordActionsAwaitingConfirmation` above 0 | An issuance or record change was sent, but its result was never confirmed. It may already be on the share | Open the draft and use **Confirm save**. The program resends the same request, which cannot create a second document |
| `lastSharedSave.result: not saved or not confirmed` | The last shared write in this session failed or was not confirmed. The size is recorded only for successful writes | Check `recordActionsAwaitingConfirmation` and the Saved work panel for the action to take |
| `lastSharedSave.bytes` above about 25,000,000 after a successful save | That case record is approaching the helper's 32 MB request limit | Refer the case to an administrator before more documents are added to it |
| `pdfOutbox` above 0 | Issued PDFs are waiting in the local outbox | Reconnect the share, then use **Review PDF outbox** |
| `Program/helper versions: Mismatch or helper unavailable` | The page and helper come from different releases | Open the program from the installed desktop shortcut |

A count is a number of items on this device. It does not prove that anything was or was not written to the share.
