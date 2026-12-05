// Notice due-date cells: final and conditional due dates, due inputs and history, and due actions.
import { esc } from "./presentation_format.js";
import { citationOnlyItem, canChooseCitationOnly, citationOnlyFollowup } from "./citation_disposition.js";
import { datedExtension, isHistoryDoc, simpleVacancy } from "./document_rules.js";
import { OC_WORD } from "./document_types.js";

/* A corrected item shows its confirmation date. A Reinspection Notice shows every due date as assigned, never as an input. */
export const dueIsFinal = (d, it) => it.done || d.type === "reinspectionNotice";

export const finalDueCell = (services, it) =>
  it.done
    ? `<span class="done-note"><strong>Corrected</strong>${esc(services.fmtDate(it.doneOn))}</span>`
    : `<span class="mono">${esc(services.fmtDate(it.due))}</span>`;

export function noticeDueSelectHTML(row) {
  const { it, num, dueSelection, dueSelected } = row;
  return dueSelection && it.dueExempt !== "snow-10.28" && !citationOnlyItem(it)
    ? '<input type="checkbox" tabindex="-1" class="no-print due-pick" style="margin:0 6px 0 0;vertical-align:middle" data-due-select="' +
        esc(it.id) +
        '" aria-label="Select item ' +
        esc(num) +
        ' for a shared due date" title="Select for a shared due date" ' +
        (dueSelected.has(it.id) ? "checked" : "") +
        ">"
    : "";
}

export function noticeAffectedHTML(row) {
  const { d, it, num, affectedRows } = row;
  return affectedRows
    ? '<label class="no-print affected-pick" style="display:block;margin:0 0 4px;font-size:12px;white-space:nowrap">' +
        '<input type="checkbox" style="margin:0 5px 0 0;vertical-align:middle" data-special-item="' +
        esc(String(it.no)) +
        '" ' +
        ((d.special?.affected || []).includes(String(it.no)) ? "checked" : "") +
        ' aria-label="Item ' +
        esc(num) +
        ' is affected by this extension">Affected</label>'
    : "";
}

export function noticeDueDisabled(row) {
  const { d, it, dis } = row;
  return (
    dis || (datedExtension(d) && !d.special?.affected?.includes(String(it.no)) ? 'disabled title="Only affected items receive a new due date"' : "")
  );
}

export function noticeDueInputs(services, row) {
  const { d, it, num } = row;
  const option = canChooseCitationOnly(d, it)
    ? '<select class="d-in no-print" tabindex="-1" data-citation-disposition="' +
      esc(it.id) +
      '" aria-label="Due date option for item ' +
      esc(num) +
      '"><option value="date">Due date</option><option value="citation-only"' +
      (citationOnlyItem(it) ? " selected" : "") +
      ">Citation only — no follow-up</option></select>"
    : "";
  if (citationOnlyItem(it)) return option;
  return (
    option +
    noticeDueSelectHTML(row) +
    noticeAffectedHTML(row) +
    '<input type="date"' +
    (d.draft && !row.locked ? ' tabindex="-1"' : "") +
    ' class="d-in due-in" data-field="due" data-id="' +
    `${esc(it.id)}` +
    '" value="' +
    `${esc(it.due || "")}` +
    '" min="' +
    `${d.correction ? "" : services.MINDUE()}` +
    '" aria-label="Due date for item ' +
    `${esc(num)}` +
    '" ' +
    `${noticeDueDisabled(row)}` +
    ">"
  );
}

export function noticeDueHistory(services, row, referralHistoryHTML) {
  const { d, it } = row;
  return d.authoringVersion >= 14
    ? referralHistoryHTML(d, it)
    : it.done
      ? `<span class="done-note"><strong>Corrected</strong>${esc(services.fmtDate(it.doneOn))}</span>`
      : '<span class="visit-list">' +
        "".concat(
          services.documentItemHistory(d, it).length
            ? services
                .documentItemHistory(d, it)
                .map(
                  (x) =>
                    `<span><b>${esc(services.fmtDate(x.on))}</b><em>${esc(OC_WORD[x.oc] || x.oc)}</em>${
                      x.cit ? `<i>Citation ${esc(x.cit)}</i>` : ""
                    }</span>`,
                )
                .join("")
            : '<span class="muted">no reinspection recorded</span>',
        ) +
        "</span>";
}

export function noticeDueValue(services, row, referralHistoryHTML) {
  const { d, it } = row;
  if (citationOnlyFollowup(d) && citationOnlyItem(it) && !it.withdrawn)
    return '<span class="done-note"><strong>Closed by initial citation</strong>No follow-up required</span>';
  return "".concat(
    it.withdrawn
      ? `<span class="done-note withdrawn-note"><strong>Withdrawn</strong>Entered in error</span>` +
          (services.hasItemInspectionHistory(d) ? referralHistoryHTML(d, it) : "")
      : isHistoryDoc(d) || services.hasItemInspectionHistory(d)
        ? noticeDueHistory(services, row, referralHistoryHTML)
        : noticeOpenDueValue(services, row),
  );
}

export function noticeConditionalDue(row) {
  const { d, it, aligned } = row;
  return aligned && d.type === "vacancyExtension" && d.special?.deadlineMode === "conditional" && d.special.affected?.includes(String(it.no));
}

// The due cell of an item that is neither withdrawn nor shown with its inspection history.
export function noticeOpenDueValue(services, row) {
  const { d, it } = row;
  return d.type === "compliance"
    ? `<span class="mono">${esc(services.fmtDate(it.doneOn || it.due))}</span>`
    : dueIsFinal(d, it)
      ? finalDueCell(services, it)
      : simpleVacancy(d)
        ? "" // R62: uncorrected items on a Vacancy Extension have no due date.
        : noticeConditionalDue(row)
          ? '<span class="conditional-due">Conditional — see conditions above</span>'
          : noticeDueInputs(services, row);
}

export function noticeDueCell(services, row, referralHistoryHTML) {
  if (!row.dueColumn) return "";
  return '<td class="c-due">' + noticeDueValue(services, row, referralHistoryHTML) + "\n        " + noticeDueActions(row) + "</td>";
}

export function noticeDueActions(row) {
  const { d, it, num, locked, struct } = row;
  return (
    "".concat(
      d.correction && !locked
        ? '<button class="lnk no-print" data-withdraw="' + `${esc(it.id)}` + '">' + `${it.withdrawn ? "Restore item" : "Withdraw item"}` + "</button>"
        : "",
    ) +
    "".concat(
      struct
        ? '<button class="rm no-print" data-del="' +
            `${esc(it.id)}` +
            '" aria-label="Remove item ' +
            `${esc(num)}` +
            '" title="Remove this item">&times;</button>'
        : "",
    )
  );
}

export const noticeDueSelectable = (services, d, locked) => d.type === "notice" && !locked && !d.correction && !services.snow.is(d);
