/* Scoped document chooser, details and special-document actions (moved from new_documents.js in original order). */
import {
  formTools,
  scope,
  e,
  abatementFields,
  extensionFields,
  allItemDetails,
  simplifiedDetails,
  leadFields,
  supplementalFields,
  detailsShell,
  reviewFields,
} from "./special_document_body.js";
import {
  activeRestrictions,
  ALL_ITEM_EXTENSIONS,
  specialType,
  supplemental,
  simplifiedBestInterest,
  allItemExtension,
  DATED_EXTENSIONS,
} from "./document_rules.js";
import { docsFor, reinspFor, insp, doc, originalNotice, draftDocFor, reinsp, recordHead } from "./writer_queries.js";
import { INSPECTORS } from "./data/inspectors.js";
import { editorState as editor } from "./editor_state.js";
import { clone } from "./record_values.js";
import { eligibility, lifecycleFaults } from "./new_document_eligibility.js";
import {
  allowedByStatus,
  scopedChoices,
  scopedStatusPick,
  scopedChoiceRadio,
  scopedReadyText,
  groups,
  scopedGroupDocumentsHTML,
  scopedSpecialDue,
  scopedSpecialNote,
  requireDated,
  syncAffected,
} from "./new_document_rules.js";
import { DOC_TYPES } from "./document_types.js";
import { html as screen, raw } from "./screen_html.js";
import { citationOnlyItem } from "./citation_disposition.js";
import { workspaceState as workspace } from "./workspace_state.js";

export function noOccupancyFields(d, s, date) {
  const { f, sel, ck } = formTools(s);
  let fields = "";
  fields +=
    sel("mode", "Action", [
      ["restrict", "Restrict human habitation"],
      ["release", "Documented written release"],
    ]) + f("effective", "Effective date", "date");
  if (s.mode === "release")
    fields +=
      sel(
        "releases",
        "Restriction being released",
        activeRestrictions(docsFor(d.caseId)).map((x) => [x.id, scope(x, x.special) + " · " + date(x.special.effective)]),
      ) +
      f("releaseInspection", "Verified reinspection date", "date") +
      f("releaseFacts", "Corrections and reinspection record", "textarea") +
      ck("placardRemoved", "Placard actually removed") +
      f("removalDate", "Actual placard removal date", "date") +
      f("releaseFormRef", "Approved written release form / procedure") +
      sel("releaseVisitId", "Verified physical reinspection", [
        ...reinspFor(d.caseId)
          .filter((r) => !r.draft)
          .map((r) => [r.id, date(r.date) + " · " + insp(r.inspectorId).name]),
        ["external", "Verified external inspection not recorded here"],
      ]) +
      (s.releaseVisitId === "external"
        ? f("releaseInspectionRef", "Verified external reinspection record reference") +
          sel(
            "releaseInspectorId",
            "Inspector who performed release reinspection",
            INSPECTORS.map((i) => [i.id, i.name]),
          ) +
          f("releaseInspectionTime", "Actual reinspection time (if known)", "time")
        : "");
  else
    fields +=
      f("findings", "Restriction findings", "textarea") +
      f("releaseConditions", "Required release conditions", "textarea") +
      sel("posting", "Posting status", [
        ["posted", "Actually posted"],
        ["pending", "Posting pending"],
      ]) +
      (s.posting === "posted" ? f("postedDate", "Actual posting date", "date") : f("prePostingRef", "Approved pre-posting order procedure")) +
      f("access", "Approved access conditions (optional)", "textarea");
  return fields;
}

export function adoptCurrentBestInterest({ services, restoreDues }) {
  const d = doc(editor.state.docId);
  if (d?.type === "bestInterestExtension" && d.draft && !services.isLocked(d) && !d.correction && !d.pendingAmendment) {
    // R62: adoption moves to the current all-item format (Reasons, no safety confirmation or signer).
    d.authoringVersion = ALL_ITEM_EXTENSIONS;
    restoreDues(d);
    // Keep earlier review data for recovery; it is not asserted as new authorization.
    services.saveDrafts();
    services.render();
    document.querySelector('[data-special="reason"]')?.focus();
  }
}

export function startNoticeFromInitial({ services, el }) {
  const src = doc(el.dataset.initialNotice);
  if (src && !originalNotice(src.caseId) && !draftDocFor(src.caseId)) {
    services.newDoc(src.caseId, "notice");
    const d = doc(editor.state.docId);
    d.items = src.items.map((i) => ({ ...clone(i), id: services.uid("x"), srcItemId: i.id }));
    services.saveDrafts();
    services.render();
  }
}

export function createCurrentCaseAction({ caseAction }) {
  const c = editor.WORK.currentAction;
  if (c?.type) caseAction(c.cid, c.type);
}

export function createWorksheetAction({ services, createSpecial }) {
  const r = reinsp(editor.state.reinspId);
  if (r && r.followupIntent) {
    if (specialType(r.followupIntent)) createSpecial(r, r.followupIntent);
    else services.docFromReinspection(r, r.followupIntent);
  }
}

export function showAnotherAction({ services, el }) {
  const r = reinsp(el.dataset.anotherAction);
  if (r) {
    editor.state.reinspId = r.id;
    editor.state.screen = "actions";
    services.render();
  }
}

export const CLICK_ACTIONS = [
  [(el) => el.hasAttribute("data-adopt-best-interest"), adoptCurrentBestInterest],
  [(el) => el.dataset.initialNotice, startNoticeFromInitial],
  [(el) => el.hasAttribute("data-create-case-action"), createCurrentCaseAction],
  [(el) => el.dataset.saveService, ({ el, saveService }) => saveService(el.dataset.saveService)],
  [(el) => el.hasAttribute("data-create-action"), createWorksheetAction],
  [(el) => el.dataset.anotherAction, showAnotherAction],
  [(el) => el.dataset.caseAction, ({ el, caseAction }) => caseAction(el.dataset.caseAction)],
];

// What blocks creating the picked document, in order; the fallback names the missing choice.
export function scopedFaults(services, r, picked, fallback) {
  return picked ? [...services.worksheetFaults(r, picked), eligibility(r, picked)].filter(Boolean) : [fallback];
}

export function scopedStatusChooser(nd, r) {
  const { services } = nd;
  const rule = r.importRule,
    allowed = allowedByStatus(r),
    list = scopedChoices(nd, r).filter((c) => allowed.includes(c[0]));
  const picked = scopedStatusPick(allowed, r);
  if (picked !== (r.followupIntent || "")) {
    r.followupIntent = picked;
    r.actionGroup = (list.find((c) => c[0] === picked) || [])[2] || "";
  }
  const faults = scopedFaults(services, r, picked, "Choose the extension type.");
  const label = (DOC_TYPES.find((t) => t.id === picked) || {}).label || rule.label;
  return screen`<section class="card no-print r26-chooser" aria-label="Document from the Accela status"><div class="card-h"><h2>Document from the Accela status</h2></div><div class="card-b"><p>Accela status <strong>${raw(e(rule.status))}</strong> → ${raw(e(rule.label))}.</p>${raw(
    allowed.length > 1
      ? screen`<fieldset><legend>Choose the extension type</legend>${raw(list.map((c) => scopedChoiceRadio(c, picked)).join(""))}</fieldset>`
      : "",
  )}<p aria-live="polite">${raw(picked ? e(label) + ": " + scopedReadyText(faults) : e(faults[0]))}</p><button class="btn btn-primary" data-create-action ${raw(faults.length ? "disabled" : "")}>Create draft</button></div></section>`;
}

// A saved choice for an already recorded visit is restored before the chooser renders.
export function restoreSavedActionChoice(r) {
  const saved = editor.WORK.actionChoices?.[r.id];
  if (saved && !r.draft) {
    r.followupIntent = saved.intent;
    r.actionGroup = saved.group;
  }
}

export function scopedChooser(nd, r) {
  const { services } = nd;
  if (r.importRule) return scopedStatusChooser(nd, r);
  restoreSavedActionChoice(r);
  const picked = r.followupIntent || "",
    list = scopedChoices(nd, r),
    group = list.find((c) => c[0] === picked)?.[2] || r.actionGroup || "",
    faults = scopedFaults(services, r, picked, "Choose the next action.");
  const available = list.filter((c) => !eligibility(r, c[0])),
    options = available.filter((c) => c[2] === group);
  return screen`<section class="card no-print r26-chooser" aria-label="Choose next action"><div class="card-h"><h2>Choose next action</h2></div><div class="card-b"><p>Use this physical inspection for one primary follow-up and compatible additional scoped documents. Each document has its own review; adding one does not record another visit.</p><fieldset><legend>What should happen next?</legend><div class="r26-groups">${raw(
    groups
      .filter(([v]) => list.some((c) => c[2] === v))
      .map(
        ([v, l]) =>
          screen`<label class="r26-choice"><input type="radio" name="action-group" data-action-group="${String(v)}" ${raw(group === v ? "checked" : "")}> ${String(l)}</label>`,
      )
      .join(""),
  )}</div></fieldset>${raw(group ? scopedGroupDocumentsHTML(options, picked) : "")}<p aria-live="polite">${raw(
    picked
      ? e((DOC_TYPES.find((t) => t.id === picked) || {}).label) + ": " + scopedReadyText(faults)
      : "No action selected. Your outcomes stay on this worksheet; check the save status before leaving.",
  )}</p><button class="btn btn-primary" data-create-action ${raw(faults.length ? "disabled" : "")}>Create draft</button><details><summary>All document types (${list.length + 1} families) / why unavailable</summary><ul><li>Official Notice — initial imported inspection only.</li>${raw(
    list
      .map(
        (c) =>
          screen`<li><strong>${raw(e(c[1]))}</strong> (${raw(supplemental({ type: c[0] }) ? "additional scoped document" : "primary follow-up")}): ${raw(e(eligibility(r, c[0]) || c[3]))}</li>`,
      )
      .join(""),
  )}</ul></details></div></section>`;
}

export const scopedDetailsHidden = (services, d) =>
  !specialType(d.type) || services.isLocked(d) || (d.correction && !simplifiedBestInterest(d) && !allItemExtension(d));

export function scopedFamilyFields(nd, d, s) {
  const { date, rowAffectedSelection } = nd;
  if (["summaryAbatement", "nonSummaryAbatement"].includes(d.type)) return abatementFields(d, s);
  if (d.type === "noOccupancy") return noOccupancyFields(d, s, date);
  return extensionFields(d, s, rowAffectedSelection);
}

export function scopedDetails(nd, d) {
  const { services } = nd;
  if (scopedDetailsHidden(services, d)) return "";
  const s = d.special || (d.special = {});
  if (allItemExtension(d)) return allItemDetails(d, s);
  if (simplifiedBestInterest(d)) return simplifiedDetails(d, s);
  let fields = leadFields(d, s);
  fields += scopedFamilyFields(nd, d, s);
  if (supplemental(d) && d.items.length) fields += supplementalFields(d, s);
  return detailsShell(d, fields, reviewFields(s));
}

export function scopedSpecialItem({ services, r, type, open, i }) {
  const res = r.results[i.id] || {};
  return {
    ...clone(i),
    id: services.uid("x"),
    srcItemId: i.id,
    due: scopedSpecialDue(r, type, open, i),
    done: res.oc === "corrected",
    doneOn: res.oc === "corrected" ? res.on || r.date : "",
    ...(["bestInterestExtension", "vacancyExtension"].includes(type) ? scopedSpecialNote(res, r) : {}),
    cite: false,
  };
}

// Opens the document this request leads to instead, when there is one; true when the request was handled.
export function scopedSpecialRedirect(nd, r, type) {
  const { services } = nd;
  if (r.docId && doc(r.docId)?.draft) {
    editor.state.docId = r.docId;
    editor.state.screen = "write";
    services.render();
    return true;
  }
  const why = eligibility(r, type),
    faults = services.worksheetFaults(r, type);
  if (why || faults.length) {
    services.toast(why || faults[0]);
    return true;
  }
  const existing = draftDocFor(r.caseId);
  if (existing) {
    editor.state.docId = existing.id;
    editor.state.screen = "write";
    services.render();
    services.toast("Resume the unfinished document before starting another.");
    return true;
  }
  return false;
}

export function scopedCreateSpecial(nd, r, type) {
  const { services, day } = nd;
  if (scopedSpecialRedirect(nd, r, type)) return;
  const src = doc(r.sourceDocId),
    s = requireDated(type, clone(r.actionDetails?.[type] || {}), ALL_ITEM_EXTENSIONS);
  s.originalDues = Object.fromEntries(src.items.map((i) => [i.no, i.due || ""]));
  const extension = ["bestInterestExtension", "vacancyExtension"].includes(type),
    open = (i) => extension && (r.results[i.id] || {}).oc !== "corrected" && !i.done && !i.withdrawn && !citationOnlyItem(i);
  const d = {
    id: services.uid("d"),
    caseId: r.caseId,
    type,
    // R62: only the extension families change format; scoped orders keep authoring 13.
    authoringVersion: extension ? ALL_ITEM_EXTENSIONS : DATED_EXTENSIONS,
    draft: true,
    status: "Draft",
    created: day(),
    mailed: "",
    cc: "",
    cits: {},
    fromDocId: src.id,
    fromReinspId: r.id,
    expectedHead: recordHead(r.caseId),
    inspectorId: r.inspectorId,
    inspDate: r.date,
    inspTime: r.time,
    special: s,
    items: src.items.map((i) => scopedSpecialItem({ services, r, type, open, i })),
  };
  syncAffected(d);
  workspace.DOCS.unshift(d);
  if (r.draft) r.docId = d.id;
  editor.state.docId = d.id;
  editor.state.screen = "write";
  services.saveDrafts();
  services.render();
}

export function scopedSpecialLifecycle(nd, d) {
  const { services } = nd;
  if (!specialType(d.type) || !d.draft || d.correction) return [];
  const src = doc(d.fromDocId),
    r = reinsp(d.fromReinspId);
  return lifecycleFaults(services, d, src, r).map((t) => ({ ok: false, t }));
}
