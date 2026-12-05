/* Document and citation-face renderers: authored notice HTML, print documents and retained court-copy definitions. */

import { citeAllowed, omitRepairDueDate, alignedExtension } from "./document_rules.js";
import { esc } from "./presentation_format.js";

import { noticeDueSelectable } from "./document_render_due.js";
import { noticeRows } from "./document_render_rows.js";
import { renderHistoryNotes, renderReferralHistory } from "./document_render_history.js";
import { renderCitAmount, renderCitationFaces } from "./document_render_citation.js";
import {
  noticeCopiesHTML,
  noticeHeaderHTML,
  noticeMailingHTML,
  noticeTableHTML,
  finishNoticeHTML,
  noticeSignerHTML,
  noticeVoidHTML,
  noticeRuledHTML,
  noticeNotesHTML,
} from "./document_render_notice_parts.js";

function renderNoticeSheet(services, d) {
  const aligned = alignedExtension(d);
  const presentation = services.initialCitations.enabled(d) && d.authoringVersion >= 11 ? services.initialCitations.preview(d) : d;
  const dueColumn = !omitRepairDueDate(d);
  const k = services.docCase(d),
    i = services.docInsp(d),
    blocks = services.docBlocks(d),
    locked = services.isLocked(d);
  const ce = locked ? "" : 'contenteditable="true"';
  const dis = locked ? "disabled" : "";
  // while the first notice is still a draft the numbering follows the order;
  // after it is issued the stored number is what the owner has in hand
  const struct = services.structEditable(d);
  // One condition for the Cite heading and every row's cell, so the columns stay aligned when only an old mark remains.
  const citeColumn = struct && (citeAllowed(d) || d.items.some((i) => i.cite));
  /* Editable-draft controls beside each row's due date (never on issued, locked or correction documents):
   on a new Official Notice, a selection for a shared due date (the Assign due dates bar applies it);
   on an authoring-13 Best Interest or Vacancy Extension, the affected-item selection. */
  const dueSelection = noticeDueSelectable(services, d, locked),
    dueSelected = new Set(d.dueWork?.selected || []),
    affectedRows = services.newDocuments.rowAffectedSelection(d);
  const rows = noticeRows(
    services,
    d,
    { aligned, ce, dis, struct, citeColumn, dueColumn, dueSelection, dueSelected, affectedRows, locked },
    (d, it) => renderHistoryNotes(services, d, it),
    (d, it) => renderReferralHistory(services, d, it),
  );

  const result =
    '<div class="sheet' +
    `${d.void ? " voided" : ""}` +
    '">\n    ' +
    "".concat(noticeVoidHTML(services, d)) +
    "\n    " +
    noticeHeaderHTML(services, d, k, i, { aligned, ce, dis, locked, presentation }) +
    noticeMailingHTML(services, d, k, ce) +
    '<div class="n-body">' +
    `${services.docBody(presentation)}` +
    "</div>\n\n\n    " +
    "".concat(noticeRuledHTML(d)) +
    "\n    " +
    noticeTableHTML(services, d, rows, citeColumn, dueColumn) +
    "\n    " +
    noticeSignerHTML(d, aligned) +
    "\n    " +
    "".concat(noticeCopiesHTML(services, d, k)) +
    "\n    " +
    "".concat(noticeNotesHTML(blocks)) +
    '\n    <div class="n-foot"><span class="mono">' +
    `${esc(k.number)}` +
    "</span></div>\n  </div>";
  return finishNoticeHTML(services, d, result, aligned);
}

function renderDocumentSheet(services, d) {
  return renderNoticeSheet(services, d) + (d.type === "citation" ? renderCitationFaces(services, d, true) : "");
}

export function createDocumentRenderer(services) {
  /* R42 presentation only: storage/publication and fixed print construction stay in their owners.
     The renderers are module functions below; this owner binds them to its scoped services. */
  return {
    documentHTML: (d) => renderDocumentSheet(services, d),
    citationFaces: (d, locked) => renderCitationFaces(services, d, locked),
    noticeHTML: (d) => renderNoticeSheet(services, d),
    citAmount: (d, it) => renderCitAmount(d, it),
    referralHistoryHTML: (d, it) => renderReferralHistory(services, d, it),
  };
}
