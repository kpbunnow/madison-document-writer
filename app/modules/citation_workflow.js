import { html, raw } from "./screen_html.js";
/* Citation editing, readiness and review consume existing pricing/history/authority services. */
import { DOCBODY } from "./document_types.js";
import { citationCopiesFor } from "./document_rules.js";
import { refreshDraftPricing } from "./citation_policy.js";
import { depositRuleFault, checkCollector, isDepositComplete } from "./citation_workflow_deposits.js";
import {
  normalizeCitationFieldValue,
  editCitationOrdinance,
  rejectCitationFieldEdit,
  citationEditTarget,
  afterCitationFieldEdit,
  editOffenseLevel,
} from "./citation_workflow_edits.js";
import { dueDateChecks, noticeLibraryCheck, citationDocumentChecks } from "./citation_workflow_checks.js";
import { chargeCard } from "./citation_workflow_cards.js";
export function createCitationWorkflow(services) {
  function depositComplete(d) {
    return isDepositComplete(services, d);
  }

  function initialCitationBody(d) {
    // R35: an initial-inspection citation replaces the Official Notice, so its letter carries the notice's order language.
    if (services.initialOrderCitation(d)) return DOCBODY.initialCitation;
    return DOCBODY.citation
      .replace(
        "<p>A reinspection found that the work on one or more items is incomplete. Below is a list of items that need further work and your new due date.</p>",
        "<p>An inspection documented the violations listed below. The compliance deadlines remain those in the Official Notice.</p>",
      )
      .replace("We are issuing a citation for the unfinished work.", "We are issuing a citation for the documented violation.")
      .replace(
        " We may also charge a $75.00 reinspection fee since the work is incomplete. The $75.00 fee is separate from the citation amount.",
        "",
      );
  }

  function citationDepositFault(c, d = null, i = null) {
    return depositRuleFault({ c, d, i, services });
  }

  function editCitation(d, id, field, value, phase = "commit") {
    // R59: the different-charge ordinance input edits the same stored charge as the section select, and a
    // charge awaiting its deposit basis keeps an editable ordinance.
    if (field === "ordOther") field = "ord";
    const c = citationEditTarget(d, id, field);
    if (!c) return;
    if (field === "offenseLevel") return editOffenseLevel(services, d, c, String(value || ""));
    value = normalizeCitationFieldValue(field, value);
    if (field === "ord") return editCitationOrdinance(services, d, id, c, value, phase);
    if (c[field] === value) return;
    if (rejectCitationFieldEdit(services, d, c, field, value)) return;
    c[field] = value;
    afterCitationFieldEdit(services, { d, id, c, field, value });
  }

  function commitCitationEdits(d) {
    for (const [id, c] of Object.entries(d?.cits || {}))
      if (Object.prototype.hasOwnProperty.call(c, "ordEditingFrom")) editCitation(d, id, "ord", c.ord);
  }

  function authoringChecks(d) {
    refreshDraftPricing(services.citationPricing, d);
    const out = [],
      collect = checkCollector(out);
    dueDateChecks(services, d, out, collect.check);
    noticeLibraryCheck(d, out);
    citationDocumentChecks(services, d, out, collect);
    return out;
  }

  function citationReview(d) {
    refreshDraftPricing(services.citationPricing, d);
    services.citationPricing.ensureShared(d);
    if (services.initialCitations.enabled(d)) d = services.initialCitations.preview(d);
    if (d.type !== "citation" || services.isLocked(d)) return "";
    refreshDraftPricing(services.citationPricing, d);
    const cards = d.items
      .filter((i) => i.cite && !i.withdrawn)
      .map((i) => chargeCard(services, d, i))
      .join("");
    return html`<section class="card no-print authoring-panel" id="citation-review"><div class="card-h"><h2>${raw(d.initialPreview ? "Initial-inspection citations · complete before issuance" : "Citation review")}</h2><div><button class="btn btn-sm" data-refresh-citation-history>Refresh citation history</button></div></div><div class="card-b"><p class="hint">Review each charge, deposit and court session. ${raw(d.initialPreview ? "All selected citations and the inspection are saved together after every check passes." : "")} Each completed charge produces ${citationCopiesFor(d).length} court copies. Expand a charge to edit its facts or inspect its pricing basis.</p>${raw(cards)}</div></section>`;
  }
  return { depositComplete, initialCitationBody, citationDepositFault, editCitation, commitCitationEdits, authoringChecks, citationReview };
}
