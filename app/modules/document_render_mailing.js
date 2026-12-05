// Printed recipients: mailing blocks, copy lines, owner and defendant lines.
import { violatorActive } from "./mailing_rules.js";
import { frozenOf } from "./document_rules.js";
import { defendantLines, ownerCopy, cleanOwnerCopyLines } from "./defendant_contact.js";

/* R62 (owner, Development 3): on authoring-16 referral, referral-update and compliance documents every observation
   note prints under the violation, oldest first, as on an Extension. Notes on corrected items print as well: the
   approved print style hides notes on corrected rows, so these notes keep an explicit display. */
/* The mailing block comes from the Violator contact when one is set, so it is not edited on the document. */
export const mailingBlockEdit = (k, ce) => (violatorActive(k) ? "" : ce);

export const mailingBlockNote = (k) =>
  violatorActive(k)
    ? '<p class="hint no-print" id="mailing-from-violator">This address block is the Violator contact. Change it in Recipients; the property owner stays in the case record.</p>'
    : "";

/* A copy prints its name and address lines; the property owner copy brings its own lines. */
export const ccEntryLines = (services, c, draft) => c.lines || services.ccLines(c, draft);

export const ccRoleHTML = (c) =>
  c.agent ? '<div class="cc-role">Registered agent</div>' : c.owner ? '<div class="cc-role">Property owner</div>' : "";

/* Owner lines an issued document retained: the current fact for every owner line, or the earlier CC-only fact. */
export const retainedOwnerLines = (d, key) => (Array.isArray(frozenOf(d)?.[key]) ? frozenOf(d)[key] : undefined);

/* Mailing block and citation defendant: drafts print a repeated owner address line once; issued documents print what
   they retained, or their original lines. */
export const printedDefendantLines = (d, k) => defendantLines(k, !!d.draft, retainedOwnerLines(d, "ownerMailingLines"));

/* New drafts clean the derived CC; issued documents use their retained fact or the original legacy lines. */
export function documentOwnerCopy(d, k) {
  const owner = ownerCopy(k);
  if (!owner) return null;
  if (d.draft) return ownerCopy(k, cleanOwnerCopyLines(k));
  const retained = retainedOwnerLines(d, "ownerMailingLines") || retainedOwnerLines(d, "ownerCopyLines");
  return retained ? ownerCopy(k, retained) : owner;
}
