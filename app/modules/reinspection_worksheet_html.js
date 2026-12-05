/* Reinspection worksheet markup (moved from reinspection.js in original order). */
import { html, raw } from "./screen_html.js";
import { recordDay } from "../assets/shared.js";
import {
  worksheetNoteLabel,
  worksheetNoAccessHint,
  worksheetCiteHTML,
  worksheetItemsHeading,
  worksheetDueIntent,
  worksheetItemContext,
} from "./worksheet_html.js";
import { doneItems, openItems, insp } from "./writer_queries.js";
import { INSPECTORS } from "./data/inspectors.js";
import { editorState as editor } from "./editor_state.js";
import { citationOnlyItem } from "./citation_disposition.js";
import { markBlanks } from "./presentation_format.js";
import { OUTCOMES } from "./document_types.js";

/* Explicit lazy UI/peer adapters preserve worksheet and walkthrough state at call time. */
export function worksheetNextDueHTML({ open, r, it, res, services, lock, dc }) {
  return open &&
    (!r.followupIntent || r.followupIntent === "undecided" || ["extension", "bestInterestExtension", "citation"].includes(r.followupIntent))
    ? html`<label class="f"><span>Next due date</span>
          <input type="date" data-ridue="${it.id}" value="${res.due || ""}" min="${services.authoring.MINDUE()}" ${lock ? "disabled" : ""}>
          <span class="hint ${dc.ok ? (dc.warn ? "warnt" : "") : "badt"}">${dc.msg}</span></label>`
    : "<div></div>";
}

export function worksheetResultFieldsHTML({ oc, it, res, r, lock, open, services, dc }) {
  return oc
    ? html`<div class="ri-fields">
        <label class="f"><span>Result date</span>
          <input type="date" data-ridate="${it.id}" value="${res.on || r.date}" max="${recordDay(today)}" ${lock ? "disabled" : ""}><span class="hint">When this result was observed; no later than this visit.</span></label>
        ${raw(worksheetNextDueHTML({ open, r, it, res, services, lock, dc }))}
      </div>
      <label class="f ri-note"><span>${worksheetNoteLabel(oc, open)}</span>
        <textarea rows="2" data-rinote="${it.id}" placeholder="What you observed, who you spoke to, anything worth having on the file" ${lock ? "disabled" : ""}>${res.note || ""}</textarea>${raw(
          worksheetNoAccessHint(oc),
        )}</label>
      ${raw(worksheetCiteHTML({ open, r, res, it, lock }))}`
    : "";
}

export function worksheetPriorVisitsHTML({ prior, services }) {
  return prior.length
    ? html`<div class="card" style="margin-bottom:16px"><div class="card-h"><h2>Earlier visits</h2></div><div class="card-b"><ul class="hist">${raw(prior.map((x) => html`<li><strong>${services.inspection.fmtDate(x.date)}</strong> — ${doneItems(x).length} corrected, ${openItems(x).length} outstanding · ${insp(x.inspectorId).name}</li>`).join(""))}</ul></div></div>`
    : "";
}

export function worksheetVisitHeaderHTML({ walkIdentity, r, srcLabel, services, src, readOnly }) {
  return (
    html`<div class="reinspection-workspace" data-worksheet-context="${walkIdentity(r)}"><p class="ri-source">Inspecting against the ${srcLabel.toLowerCase()} issued ${services.inspection.fmtDate(src.mailed || src.created)}. Original item numbers and wording stay with the issued document.</p>\n     ` +
    html`<div class="card ri-visit" style="margin-bottom:16px"><div class="card-b">\n       <div class="grid g2">\n         <label class="f"><span>Actual inspection date and time</span><span class="ri-when">` +
    html`<input type="date" id="ri-date" value="${r.date}" max="${recordDay(today)}" ${readOnly ? "disabled" : ""}>` +
    html`<input type="time" id="ri-time" value="${r.time || ""}" aria-label="Reinspection time" ${readOnly ? "disabled" : ""}></span>` +
    html`<span class="hint">The physical visit. Item result dates and future deadlines are separate below.</span></label>\n         ` +
    html`<label class="f"><span>Inspector</span><select id="ri-insp" ${readOnly ? "disabled" : ""}>${raw(INSPECTORS.map((x) => html`<option value="${x.id}" ${r.inspectorId === x.id ? "selected" : ""}>${x.name}</option>`).join(""))}</select></label>\n       </div>\n       `
  );
}

export function worksheetBodyHTML({
  walkPanel,
  rowsShown,
  src,
  prior,
  services,
  left,
  r,
  rows,
  readOnly,
  worksheetChecks,
  worksheetCheckPanel,
  verdict,
  closed,
}) {
  return html`${raw(walkPanel)}
       ${raw(
         editor.state.riFilter
           ? html`<p class="ri-filtered">Showing ${rowsShown} of ${src.items.length} items. This only changes what you are looking at &mdash; every item still goes on the document.</p>`
           : "",
       )}
       </div></div>
     ${raw(worksheetPriorVisitsHTML({ prior, services }))}
     <h2 class="ri-items-heading">${worksheetItemsHeading(left, rowsShown, src)}</h2>
     ${raw(
       r.previousDraft
         ? html`<div class="banner info"><div>Previous document draft retained. <button class="btn" id="btn-previousdraft">Restore previous draft and inspection</button><button class="btn" id="btn-exportprevious">Download previous draft</button></div></div>`
         : "",
     )}
     ${raw(worksheetDueIntent(r) ? services.inspection.duePanel(r, true) : "")}${raw(rows)}

     ${raw(
       !readOnly
         ? html`<details class="ri-checks"><summary>Inspection checks · ${worksheetChecks(r).filter((c) => !c.soft).length} to resolve before a document</summary>${raw(worksheetCheckPanel(r))}</details>`
         : "",
     )}
     ${raw(verdict)}
     ${raw(!closed ? services.authoring.newDocuments.chooser(r) : html`<button class="btn" data-open="${r.docId}">Open the document</button>`)}
     <div class="ri-foot"><button class="btn" id="btn-risave">Save draft &amp; return to Workspace</button></div></div>`;
}

export function worksheetCarriedHTML({ carried, oc, res, services }) {
  return carried
    ? html`<p class="ri-carried">${raw(
        oc === "withdrawn"
          ? "Withdrawn as entered in error; excluded from compliance counts."
          : html`Cleared on ${services.inspection.fmtDate(res.on)} and carried forward.`,
      )}</p>`
    : "";
}

export function worksheetItemHTML({ it, src, r, readOnly, dueCheck, services }) {
  const { ix, res, oc, walkCurrent, late, open, carried, lock, dc, walkHidden } = worksheetItemContext({ src, it, r, readOnly, dueCheck });
  if (citationOnlyItem(it) && !it.withdrawn)
    return html`<div class="ri-item" data-ri-item="${it.id}"><div class="ri-top"><span class="ri-no">${it.no}.</span><span class="ri-ttl">${it.title || "Violation item"}</span></div><div class="ri-body">${raw(markBlanks(it.text || ""))}</div><p class="ri-carried">Closed by initial citation; no follow-up required. Excluded from compliance counts.</p></div>`;
  return html`<div class="ri-item ${walkCurrent ? "ri-walk-current" : ""}" data-ri-item="${it.id}" data-oc="${oc}" ${walkHidden ? "hidden" : ""} ${raw(walkCurrent ? html`data-ri-walk-current="true" aria-current="step" tabindex="-1"` : "")}>
      <div class="ri-top">
        <span class="ri-no">${it.no || String(ix + 1)}.</span>
        <span class="ri-ttl">${it.title || "Violation item"}</span>
        ${raw((it.sections || []).map((x) => html`<span class="cite-sec">${x}</span>`).join(""))}
        <span class="ri-due ${late ? "over" : ""}">Was due ${services.inspection.fmtDate(it.due)}</span>
      </div>
      <div class="ri-body">${raw(markBlanks(it.text || ""))}</div>
      <div class="seg" role="group" aria-label="Result for item ${it.no || String(ix + 1)}">
        ${raw(OUTCOMES.map((o) => html`<button data-setoc="${o.id}" data-item="${it.id}" ${lock ? "disabled" : ""} aria-pressed="${oc === o.id ? "true" : "false"}">${o.label}</button>`).join(""))}
      </div>
      ${raw(worksheetCarriedHTML({ carried, oc, res, services }))}
      ${raw(worksheetResultFieldsHTML({ oc, it, res, r, lock, open, services, dc }))}
      </div>`;
}

export function worksheetCheckPanelHTML(list, checkRowHTML) {
  return list.length
    ? html`<section class="card no-print"><div class="card-h"><h2>Inspection checks</h2></div><div class="card-b">${raw(list.map((c, ix) => checkRowHTML(c, ix, true)).join(""))}</div></section>`
    : "";
}

export function reinspectionCheckRowHTML(services, c, ix, worksheet = false) {
  return html`<div class="check ${c.ok ? "pass" : c.soft ? "note" : "fail"}"><span class="m">${c.ok ? "✓" : c.soft ? "·" : "!"}</span><div><span id="check-msg-${worksheet ? "visit" : "doc"}-${ix}">${c.t}</span>${raw(
    !c.ok
      ? html`<div class="check-links">${raw(
          (c.targets || [])
            .map(
              (target, n) =>
                html`<button type="button" class="check-link" data-check-index="${ix}" data-check-target="${n}" ${raw(worksheet === true ? html`data-check-worksheet="1"` : "")}>${target.label}</button>`,
            )
            .join(""),
        )}</div>`
      : "",
  )}</div></div>`;
}
