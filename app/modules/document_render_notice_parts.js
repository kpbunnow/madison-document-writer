// Notice sheet parts: copies, mailing rows, title, inspection fields, header, table, signer, void and ruled marks.
import { documentOwnerCopy, ccEntryLines, ccRoleHTML, mailingBlockEdit, printedDefendantLines, mailingBlockNote } from "./document_render_mailing.js";
import { copiesOf, emailList } from "./mailing_rules.js";
import { esc, nl2 } from "./presentation_format.js";
import { DOC_TYPES } from "./document_types.js";
import { hasOwnInsp, isHistoryDoc, specialType, simpleVacancy, frozenOf } from "./document_rules.js";
import { LOGO } from "./data/build_identity.js";
import { mailingMaxDay, recordDay } from "../assets/shared.js";
import { INSPECTORS } from "./data/inspectors.js";

export function noticeCopiesHTML(services, d, k) {
  // the agent is served a copy as a matter of course
  const ag = services.agentLines(k);
  const cc = [documentOwnerCopy(d, k), ...copiesOf(k)]
    .filter((c) => c && ccEntryLines(services, c, !!d.draft).length)
    .concat(ag.length ? [{ name: ag[0], addr: ag[1] || "", city: ag[2] || "", agent: true }] : []);
  const mailRows = noticeMailRows(d, k);
  if (!cc.length && !mailRows.length) return "";
  return (
    '<div class="n-cc">\n        ' +
    "".concat(
      cc.length
        ? '<div class="cc-row"><span class="cc-l">CC:</span><div class="cc-set">' +
            "".concat(
              cc
                .map(
                  (c) =>
                    '<div class="cc-one">' +
                    `${ccEntryLines(services, c, !!d.draft)
                      .map((l) => `<div>${esc(l)}</div>`)
                      .join("")}` +
                    "" +
                    `${ccRoleHTML(c)}` +
                    "</div>",
                )
                .join(""),
            ) +
            "</div></div>"
        : "",
    ) +
    "\n        " +
    "".concat(noticeMailRowHTML(d, mailRows)) +
    "\n      </div>"
  );
}

// The email recipients shown under the copies: those selected on a draft, those prepared on an issued document.
export function noticeMailRows(d, k) {
  const sent = d.emailedTo || [],
    draftMail = d.draft
      ? emailList(k).filter(
          (e) => e && e.on !== false && (!Array.isArray(d.emailSelection) || d.emailSelection.includes(e.addr + "|" + (e.kind || "Other"))),
        )
      : [];
  return (d.draft ? draftMail : sent).filter((e) => String(e?.addr || "").trim());
}

export function noticeMailRowHTML(d, mailRows) {
  return mailRows.length
    ? '<div class="cc-row cc-mail"><span class="cc-l">' +
        `${d.draft ? "Email recipients:" : "Email copy prepared for:"}` +
        '</span><div class="cc-set">' +
        `${mailRows.map((e) => `<div>${esc(e.kind || "Other")} &mdash; ${esc(e.addr)}</div>`).join("")}` +
        "</div></div>"
    : "";
}

export function noticeTitleHTML(d, aligned) {
  const ty = DOC_TYPES.find((x) => x.id === d.type) || {};
  if (!ty.pfx) return "Building Inspection Official Notice";
  return ty.stacked && !aligned
    ? `<span class="pfx">${esc(ty.pfx)}</span><br>${esc(ty.heading || "Building Inspection Official Notice")}`
    : `<span class="pfx">${esc(ty.pfx)} - </span>Building Inspection Official Notice`;
}

export function noticeInspectionFieldsHTML(d, k, dis) {
  return hasOwnInsp(d)
    ? '<input type="date" class="d-in hdr-in" data-doc="inspDate" value="' +
        `${esc(d.inspDate || "")}` +
        '" aria-label="Inspection date" ' +
        `${dis}` +
        '><input type="time" class="d-in hdr-in hdr-time" data-doc="inspTime" val' +
        'ue="' +
        `${esc(d.inspTime || "")}` +
        '" aria-label="Inspection time" ' +
        `${dis}` +
        ">"
    : '<input type="date" class="d-in hdr-in" data-case="date" value="' +
        `${esc(k.date || "")}` +
        '" aria-label="Inspection date" ' +
        `${dis}` +
        '><input type="time" class="d-in hdr-in hdr-time" data-case="time" value=' +
        '"' +
        `${esc(k.time || "")}` +
        '" aria-label="Inspection time" ' +
        `${dis}` +
        ">";
}

export function noticeHeaderHTML(services, d, k, i, context) {
  const { aligned, ce, dis, locked, presentation } = context;
  return (
    '<div class="n-head">' +
    '<img class="n-seal" src="' +
    `${LOGO}` +
    '" alt="City of Madison Building Inspection">\n      <div class="n-headmain"><div class="n-title' +
    `${!aligned && (DOC_TYPES.find((x) => x.id === d.type) || {}).stacked ? " stacked" : ""}` +
    '"' +
    (aligned ? ' style="font-size:11pt!important"' : "") +
    ">" +
    "".concat(noticeTitleHTML(presentation, aligned)) +
    '</div>\n      <div class="n-meta">\n        <dl class="n-col">\n          <dt>Case number:</dt><dd><strong class="ed" ' +
    `${ce}` +
    ' data-case="number" aria-readonly="' +
    `${services.eventsFor(d.caseId).length ? "true" : "false"}` +
    '">' +
    `${esc(k.number)}` +
    "</strong></dd>\n          <dt>Inspection date:</dt><dd>" +
    "".concat(noticeInspectionFieldsHTML(d, k, dis)) +
    '</dd>\n          <dt>Mailed date:</dt><dd><input type="date" class="d-in hdr-in" data-doc="mailed" value="' +
    `${esc(d.mailed || "")}` +
    '" max="' +
    `${mailingMaxDay(services.initialCitations.enabled(d) ? "citation" : d.type)}` +
    '" aria-label="Mailed date" ' +
    `${dis}` +
    '></dd>\n        </dl>\n        <dl class="n-col">\n          <dt>Property:</dt><dd><strong class="ed" ' +
    `${ce}` +
    ' data-case="address">' +
    `${esc(k.address)}` +
    "</strong></dd>\n          <dt>Inspector:</dt><dd>" +
    "".concat(
      locked
        ? `<span class="n-insp-name">${esc(i.name)}</span>`
        : '<select class="d-in hdr-in" data-doc="inspectorId" aria-label="Signing i' +
            'nspector">' +
            "".concat(INSPECTORS.map((x) => `<option value="${x.id}" ${i.id === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")) +
            "</select>",
    ) +
    '\n            <div class="n-insp-l">' +
    `${esc(i.title)}` +
    '</div>\n            <div class="n-insp-l">' +
    `${esc(i.phone)}` +
    '</div>\n            <div class="n-insp-l">' +
    `${esc(i.email)}` +
    "</div></dd>\n        </dl>\n      </div></div></div>\n\n    "
  );
}

export function noticeMailingHTML(services, d, k, ce) {
  return (
    '<div class="n-owner">' +
    '<div class="ed" ' +
    `${mailingBlockEdit(k, ce)}` +
    ' data-case="ownerBlock" data-ph="Owner and mailing address" style="white-space:pre-wrap">' +
    `${esc(printedDefendantLines(d, k).join("\n"))}` +
    "</div>" +
    mailingBlockNote(k) +
    '</div>\n    <div class="win-note no-print">Envelope window</div>\n    <div class="n-winspace" aria-hidden="true"></div>\n\n    ' +
    `${services.revisionPrintNote(d)}` +
    "\n    "
  );
}

export function noticeTableHTML(services, d, rows, citeColumn, dueColumn) {
  return (
    '<table class="notice"><thead><tr><th class="c-no">Item No.</th><th class="c-sec">Violation Section No.</th><th class="c-ab">Abate</th><th>Corrections Required</th>' +
    `${citeColumn ? '<th class="c-cite no-print">Cite</th>' : ""}` +
    (dueColumn
      ? '<th class="c-due">' +
        `${services.hasItemInspectionHistory(d) ? "Inspection History" : isHistoryDoc(d) ? "" : d.type === "compliance" ? "Date Complied" : "Due Date"}` +
        "</th>"
      : "") +
    "</tr></thead>\n      <tbody>" +
    "".concat(rows || '<tr class="n-empty"><td colspan="6">No items yet — use Violation Items to add violations.</td></tr>') +
    "</tbody></table>"
  );
}

export function finishNoticeHTML(services, d, result, aligned) {
  if (services.snow.is(d) && d.authoringVersion >= 9)
    return result
      .replace('<div class="n-body">', '<div class="n-body snow-cover">')
      .replace(/<table class="notice">[\s\S]*?<\/table>/, "")
      .replace(/<div class="addwrap no-print">[\s\S]*?<\/div>/, "");
  if (!specialType(d.type) || aligned) return result;
  const narrative = services.docBody(d).match(/<p>[\s\S]*?<\/p>/g) || [];
  return result
    .replace('<div class="n-head">', '<div class="n-head r26-header">')
    .replace(/<div class="n-body">[\s\S]*?<\/div>/, '<div class="n-body"></div>')
    .replace(/<p class="n-ruled">[\s\S]*?<\/p>/, "")
    .replace(
      /<table class="notice">[\s\S]*?<\/table>/,
      '<table class="notice r26-narrative"><thead><tr><th aria-label="Order and conditions"></th></tr></thead><tbody>' +
        narrative.map((p) => "<tr><td>" + p + "</td></tr>").join("") +
        "</tbody></table>",
    );
}

export const noticeShowsSigner = (d, aligned) => aligned && !(d.type === "bestInterestExtension" && d.authoringVersion >= 15) && !simpleVacancy(d);

// The frozen authorized signer's field, else the draft's own, else the blank mark.
export const noticeSignerField = (d, key, draftKey) => (d.correction ? null : frozenOf(d)?.authorizedSigner)?.[key] || d.special?.[draftKey] || "◯";

export function noticeSignerHTML(d, aligned) {
  return noticeShowsSigner(d, aligned)
    ? '<div class="extension-signer"><p>' +
        esc(noticeSignerField(d, "name", "signerName")) +
        "\n" +
        esc(noticeSignerField(d, "title", "signerTitle")) +
        "</p></div>"
    : "";
}

export function noticeVoidHTML(services, d) {
  return d.void
    ? '<div class="void-wm" aria-hidden="true"><span>VOID</span></div>\n      <d' +
        'iv class="void-note">Voided ' +
        `${esc(services.fmtDate(recordDay(d.void.at)))}` +
        "" +
        `${d.void.reason ? " &mdash; " + esc(d.void.reason) : ""}` +
        "</div>"
    : "";
}

export function noticeRuledHTML(d) {
  return d.type !== "compliance" && d.items.some((x) => x.done)
    ? '<p class="n-ruled">Items already corrected are listed below ruled throug' +
        "h, with the date we confirmed them. The remaining items are still outsta" +
        "nding.</p>"
    : "";
}

export function noticeNotesHTML(blocks) {
  return blocks.length ? `<div class="n-notes">${blocks.map((b) => `<h4>${esc(b.label)}</h4><div>${nl2(b.text)}</div>`).join("")}</div>` : "";
}
