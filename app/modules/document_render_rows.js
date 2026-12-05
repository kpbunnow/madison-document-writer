// Notice violation rows: number, sections, abatement, action and citation cells.
import { esc, editableBlanks, countBlanks } from "./presentation_format.js";
import { isHistoryDoc, citeAllowed } from "./document_rules.js";
import { noticeDueValue, noticeDueActions, noticeDueCell } from "./document_render_due.js";

export function noticeNumberCell(row) {
  const { d, it, ix, struct, num, b } = row;
  return (
    '<td class="c-no">' +
    "\n        " +
    "".concat(
      struct
        ? '<span class="grip no-print" data-grip="' +
            `${esc(it.id)}` +
            '" role="button" tabindex="0" aria-label="Reorder item ' +
            `${esc(num)}` +
            '; use up or down arrow" title="Drag or use arrow keys to reorder">&#1026' +
            '2;</span><button class="gbtn no-print" data-move="' +
            `${esc(it.id)}` +
            '" data-direction="up" aria-label="Move item ' +
            `${esc(num)}` +
            ' up" ' +
            `${ix === 0 ? "disabled" : ""}` +
            '>↑</button><button class="gbtn no-print" data-move="' +
            `${esc(it.id)}` +
            '" data-direction="down" aria-label="Move item ' +
            `${esc(num)}` +
            ' down" ' +
            `${ix === d.items.length - 1 ? "disabled" : ""}` +
            '>↓</button>\n          <button class="gbtn no-print" data-grpbtn="' +
            `${esc(it.id)}` +
            '" aria-label="Location heading for item ' +
            `${esc(num)}` +
            '" title="Location heading">&#9143;</button>'
        : "",
    ) +
    '\n        <span class="num">' +
    `${esc(num)}` +
    '.</span>\n        <span class="bl" data-blanks="' +
    `${esc(it.id)}` +
    '" style="' +
    `${b ? "" : "display:none"}` +
    '">' +
    `${b}` +
    "&nbsp;blank" +
    `${b === 1 ? "" : "s"}` +
    "</span></td>\n      "
  );
}

export function noticeSectionsCell(row) {
  const { d, it, rce } = row;
  return (
    '<td class="c-sec">' +
    '<div class="sec-list ed" ' +
    `${rce}` +
    (rce && d.draft ? ' tabindex="-1"' : "") +
    ' data-field="sections" data-id="' +
    `${esc(it.id)}` +
    '" data-ph="section">' +
    `${it.sections.map((x) => esc(d.authoringVersion >= 9 ? it.printedReferences?.[x] || x : x)).join("<br>")}` +
    "</div></td>\n      "
  );
}

export function noticeAbatementCell(row) {
  const { d, it, dis } = row;
  return (
    '<td class="c-ab">' +
    "".concat(
      d.type === "compliance" && d.authoringVersion >= 15
        ? `<span class="ab-fixed">${typeof it.abate === "boolean" ? (it.abate ? "Yes" : "No") : "Unavailable"}</span>`
        : it.done
          ? "&mdash;"
          : d.type !== "notice"
            ? `<span class="ab-fixed">${it.abate ? "Yes" : "No"}</span>`
            : '<button class="ab-btn" data-abate="' +
              `${esc(it.id)}` +
              '" data-on="' +
              `${it.abate ? 1 : 0}` +
              '" ' +
              `${dis}` +
              ">" +
              `${it.abate ? "Yes" : "No"}` +
              "</button>",
    ) +
    "</td>\n      "
  );
}

export function noticeActionCell(services, row, historyNotesHTML) {
  const { d, it, rce } = row;
  return (
    '<td class="corr">' +
    "".concat(it.withdrawn ? `<p class="withdrawn-note"><strong>Withdrawn as entered in error.</strong> ${esc(it.withdrawalReason || "")}</p>` : "") +
    '<div class="ed" ' +
    `${rce}` +
    ' data-field="text" data-id="' +
    `${esc(it.id)}` +
    '" data-ph="Corrective action" style="white-space:pre-wrap">' +
    `${editableBlanks(it.text)}` +
    "</div>" +
    `${d.draft ? services.catalogDraftNotice(it) : ""}` +
    "\n        " +
    "".concat(
      isHistoryDoc(d) || services.hasItemInspectionHistory(d)
        ? d.authoringVersion >= 16
          ? historyNotesHTML(d, it)
          : (d.authoringVersion >= 14 ? [] : services.documentItemHistory(d, it))
              .filter((x) => x.note)
              .map(
                (x) =>
                  '<div class="it-note"><span class="it-note-h">Inspector\'s note &middot; ' +
                  `${esc(services.fmtDate(x.on))}` +
                  "</span>" +
                  `${esc(x.note)}` +
                  "</div>",
              )
              .join("")
        : it.note
          ? '<div class="it-note"><span class="it-note-h">Inspector\'s note &middot; ' +
            `${esc(services.fmtDate(it.noteOn))}` +
            '</span><span class="ed" ' +
            `${rce}` +
            ' data-field="note" data-id="' +
            `${esc(it.id)}` +
            '" style="white-space:pre-wrap">' +
            `${esc(it.note)}` +
            "</span></div>"
          : "",
    ) +
    (!row.dueColumn && d.draft ? '<div class="no-print">' + noticeDueValue(services, row, () => "") + noticeDueActions(row) + "</div>" : "") +
    "</td>\n      "
  );
}

export function noticeCitationCell(row) {
  const { d, it, citeColumn } = row;
  return (
    "".concat(
      !citeColumn
        ? ""
        : !it.done && (citeAllowed(d) || it.cite)
          ? '<td class="c-cite no-print"><label title="Issue a citation with this not' +
            'ice"><input type="checkbox" tabindex="-1" data-notecite="' +
            `${esc(it.id)}` +
            '" ' +
            `${it.cite ? "checked" : ""}` +
            "><span>Cite</span></label></td>"
          : '<td class="c-cite no-print"></td>',
    ) + "\n      "
  );
}

export const noticeRowNumber = (struct, it, ix) => (struct ? String(ix + 1) : it.no || String(ix + 1));

export const noticeRowLocked = (d, it) => (it.done && !d.correction) || it.withdrawn;

export const noticeRowDone = (d, it) => (it.done && d.type !== "compliance") || (d.correction && it.withdrawn);

export function noticeRows(services, d, context, historyNotesHTML, referralHistoryHTML) {
  const { aligned, ce, dis, struct, citeColumn, dueColumn, dueSelection, dueSelected, affectedRows, locked } = context;
  let last = null;
  return d.items
    .map((it, ix) => {
      let head = "";
      const g = (it.group || "").trim();
      if (g !== last) {
        last = g;
        if (g)
          head =
            '<tr class="grp"><td colspan="' +
            (dueColumn ? 5 : 4 + Number(citeColumn)) +
            '"><span class="ed" ' +
            `${ce}` +
            ' data-field="group" data-id="' +
            `${esc(it.id)}` +
            '">' +
            `${esc(g)}` +
            "</span></td></tr>";
      }
      const b = countBlanks(it.text);
      const num = noticeRowNumber(struct, it, ix);
      const rce = noticeRowLocked(d, it) ? "" : ce;
      const row = { d, it, ix, num, b, rce, struct, dis, citeColumn, dueColumn, locked, aligned, dueSelected, dueSelection, affectedRows };
      return (
        head +
        '<tr data-row="' +
        `${esc(it.id)}` +
        '" class="' +
        `${noticeRowDone(d, it) ? "done" : ""}` +
        '">\n      ' +
        noticeNumberCell(row) +
        noticeSectionsCell(row) +
        noticeAbatementCell(row) +
        noticeActionCell(services, row, historyNotesHTML) +
        noticeCitationCell(row) +
        noticeDueCell(services, row, referralHistoryHTML) +
        "</tr>"
      );
    })
    .join("");
}
