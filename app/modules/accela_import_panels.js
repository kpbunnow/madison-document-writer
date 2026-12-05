/* Accela import review panels and dialog markup (moved from accela_import.js in original order). */
import { esc } from "./presentation_format.js";
import { html, raw } from "./screen_html.js";
import {
  BLOCKERS_ID,
  importErrorPanel,
  continuationOnly,
  continuationPanel,
  reportCasePicker,
  importStartLabel,
  importReviewAddress,
  existingCaseContinuity,
  manualDateFields,
  blockerBanner,
  shareRecheckButton,
  caseChangeDetails,
  importGoDisabled,
  importBlockersLink,
  CANCEL_IMPORT,
  SAVE_WORK,
} from "./accela_import_rules.js";
import { importsState as imports } from "./imports_state.js";
import { draftDocFor, draftReinspFor } from "./writer_queries.js";
import { accStatusEligible } from "./accela_report.js";
import { editorState as editor } from "./editor_state.js";

// The facts of one candidate: the inspector on the first line, then the inspection type, date and status on one line.
// Only the returned values are shown, without labels.
export function inspectionSummary(services, x) {
  const when = x.date ? services.fmtDate(x.date) + (x.time ? " at " + services.fmtTime(x.time) : " · time not supplied") : "not supplied";
  const fact = (label, value) => '<span data-import-field="' + label + '"><strong>' + esc(value || "not supplied") + "</strong></span>";
  return (
    fact("Inspector", x.inspectorName) +
    '<span class="import-facts">' +
    [fact("Inspection type", x.type), fact("Date", when), fact("Status", x.status)].join(" · ") +
    "</span>"
  );
}

export function inspectionChoices(services, acc, choices, visibleBlockers) {
  if (choices.length > 1)
    return html`<fieldset class="import-choices"><legend>Choose the inspection result you are documenting</legend><p class="hint">Several eligible inspection results are available; choose one to continue.</p>${raw(
      "".concat(
        choices
          .map(
            (x) =>
              '<button type="button" class="import-inspection ' +
              `${x.i === acc.sel ? "is-selected" : ""}` +
              '" data-accsel="' +
              `${x.i}` +
              '" aria-pressed="' +
              `${x.i === acc.sel}` +
              '" ' +
              `${x.i === acc.sel && visibleBlockers.length ? 'aria-describedby="' + BLOCKERS_ID + '"' : ""}` +
              " " +
              `${imports.LOOKUP_BUSY ? "disabled" : ""}` +
              ">" +
              `${inspectionSummary(services, x)}` +
              "</button>",
          )
          .join(""),
      ),
    )}</fieldset>`;
  return choices.length === 1 ? `<div class="import-selected">${inspectionSummary(services, choices[0])}</div>` : "";
}

// R62: results that cannot be used are listed, greyed and not selectable, each with its reason.
export function unavailableInspections(services, unavailable) {
  return unavailable.length
    ? '<div class="import-unavailable-list"><h3>Not available for import</h3>' +
        unavailable
          .map(
            (x) =>
              '<div class="import-selected import-unavailable" aria-disabled="true">' +
              inspectionSummary(services, x) +
              '<span class="import-why">Not available: ' +
              esc(x.why || "status " + (x.status || "not supplied") + " has no document rule") +
              "</span></div>",
          )
          .join("") +
        "</div>"
    : "";
}

export function importPanelHTML(services, acc, p) {
  if (acc.errors?.length) return importErrorPanel(acc);
  if (continuationOnly(p, acc)) {
    const unfinished = draftDocFor(p.existing.id) || draftReinspFor(p.existing.id) || services.unissuedVisitFor(p.existing.id);
    return continuationPanel(acc, p, unfinished);
  }
  return availableImportPanelHTML(services, acc, p);
}

export const importUnfinishedWork = (services, k) => k && (draftDocFor(k.id) || draftReinspFor(k.id) || services.unissuedVisitFor(k.id));

export function availableImportPanelHTML(services, acc, p) {
  const c = p.c,
    k = p.existing;
  if (!c) return "";
  const choices = p.candidates.filter((x) => x.selectable && accStatusEligible(x.status, x.type)),
    unavailable = p.candidates.filter((x) => !(x.selectable && accStatusEligible(x.status, x.type)));
  const pick = reportCasePicker(acc);
  const visibleBlockers = p.blockers.filter((b) => !(choices.length > 1 && b === "Choose the inspection result you are documenting."));
  const inspections = inspectionChoices(services, acc, choices, visibleBlockers);
  const notAvailable = unavailableInspections(services, unavailable);
  const unfinished = importUnfinishedWork(services, k);
  const label = importStartLabel(k, p);
  return html`<section class="card acc import-review"><div class="card-h"><div><h2>${c.number}</h2><p>${importReviewAddress(k, p)}</p></div><span class="pill">${raw(k ? "Existing case" : "New case")}</span></div><div class="card-b">\n    ${raw(pick)}\n    ${raw(existingCaseContinuity(p, k, unfinished))}\n    ${raw(inspections)}${raw(notAvailable)}\n    ${raw(manualDateFields(p, acc))}\n    ${raw(p.warnings.map((w) => `<p class="banner warn">${esc(w)}</p>`).join(""))}\n    ${raw(blockerBanner(visibleBlockers))}\n    ${raw("".concat(shareRecheckButton(acc)))}\n    ${raw(caseChangeDetails(k, p))}\n    \n    <p class="hint">Case details change only when you confirm. Save draft &amp; return to Workspace keeps this review on this device when saving succeeds.</p>\n    <div class="acc-go"><button class="btn ${raw(unfinished ? "" : "btn-primary")}" id="acc-go" ${raw(importGoDisabled(p))}${raw(importBlockersLink(visibleBlockers))}>${raw(label)}</button>${raw(CANCEL_IMPORT)}</div>\n  </div></section>`;
}

export function importDialogBody(review) {
  if (editor.state.acc) return review();
  if (imports.LOOKUP_BUSY) return '<p role="status" aria-live="polite">Finding the available inspections…</p>';
  return html`<div role="status" aria-live="polite"><div class="banner alert"><div>${imports.LOOKUP_ERROR}</div></div></div>`;
}

export const importDialogOpen = () => !!(imports.LOOKUP_BUSY || imports.LOOKUP_ERROR || editor.state.acc);

export function importDialogHTML(review) {
  if (!importDialogOpen()) return "";
  const acc = editor.state.acc,
    number = acc?.cases?.[acc.caseIx || 0]?.number || editor.WORK.entry["lookup-number"] || "";
  return html`<div class="modal import-dialog" data-import-dialog><div class="modal-box" role="dialog" aria-modal="true"><div class="modal-h"><h2>Inspections for ${number || "this case"}</h2></div><div class="modal-b">${raw(importDialogBody(review))}</div><div class="modal-f">${raw(SAVE_WORK)}<button class="btn" type="button" id="acc-exit">Exit</button></div></div></div>`;
}
