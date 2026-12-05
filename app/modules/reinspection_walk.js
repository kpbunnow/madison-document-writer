/* Guided item-by-item reinspection walk (moved from reinspection.js in original order). */
import { editorState as editor } from "./editor_state.js";
import { doc, reinsp, docCase } from "./writer_queries.js";
import { ocOf } from "./document_rules.js";
import { reinspectionDueCheck } from "./reinspection_followup.js";
import { walkSourceItem, recordedOutcomeResult } from "./reinspection_rules.js";
import { OUTCOMES } from "./document_types.js";
import { ownValue, clone, assignOwnData, stableJSON } from "./record_values.js";
import { workspaceState as workspace } from "./workspace_state.js";

/* app functions; direct dependencies use explicit shared state. */

export function reinspectionWalkIdentity(services, r) {
  return r && r.caseId + "|" + r.id + "|" + r.sourceDocId;
}

export function reinspectionClearWalk(services) {
  editor.state.riWalk = false;
  editor.state.riWalkContext = null;
  editor.state.riWalkItem = null;
  editor.state.riWalkUndo = null;
  editor.state.riWalkSkipped = [];
  editor.state.riWalkStage = "outcome";
}

export function reinspectionRestoreWalkFor(services, r) {
  const saved = editor.WORK.walk;
  if (saved?.context !== reinspectionWalkIdentity(services, r)) {
    editor.WORK.walk = null;
    return;
  }
  editor.state.riWalk = true;
  editor.state.riWalkContext = saved.context;
  editor.state.riWalkItem = saved.item;
  editor.state.riWalkUndo = saved.undo || null;
  editor.state.riWalkMode = saved.mode === "details" ? "details" : "quick";
  editor.state.riWalkSkipped = Array.isArray(saved.skipped) ? saved.skipped : [];
  editor.state.riWalkStage = saved.stage === "details" ? "details" : "outcome";
  if (!reinspectionEnsureWalkContext(services)) editor.WORK.walk = null;
}

// The walk's source document while its context still holds, or null when the walk must be cleared.
export function walkContextSource(services, r) {
  if (!r || !r.draft || r.docId || editor.state.riWalkContext !== reinspectionWalkIdentity(services, r)) return null;
  const src = doc(r.sourceDocId);
  if (!src || src.caseId !== r.caseId) return null;
  if (editor.state.riWalkItem && !src.items.some((it) => it.id === editor.state.riWalkItem && !it.withdrawn && !(r.results[it.id] || {}).carried))
    return null;
  return src;
}

export function reinspectionEnsureWalkContext(services) {
  const r = editor.state.screen === "reinspect" && reinsp(editor.state.reinspId);
  const src = walkContextSource(services, r);
  if (!src) {
    reinspectionClearWalk(services);
    return false;
  }
  if (editor.state.riWalkUndo && !src.items.some((it) => it.id === editor.state.riWalkUndo.itemId && !it.withdrawn)) editor.state.riWalkUndo = null;
  editor.state.riWalkSkipped = editor.state.riWalkSkipped.filter((id) =>
    src.items.some((it) => it.id === id && !it.withdrawn && !(r.results[id] || {}).carried),
  );
  return true;
}

export function reinspectionNextWalkItem(services, r) {
  const src = r && doc(r.sourceDocId);
  return (src && src.items.find((it) => !it.withdrawn && !(r.results[it.id] || {}).carried && !ocOf(r, it.id))) || null;
}

export function reinspectionFocusWalkItem(services) {
  const current = document.querySelector('[data-ri-walk-current="true"]');
  if (!current) {
    document.querySelector('[data-riwalk="off"]')?.focus();
    return;
  }
  const action = current.querySelector("[data-setoc]:not([disabled])");
  if (action) action.focus();
  else current.focus();
  if (current.scrollIntoView) current.scrollIntoView({ block: "center", behavior: "smooth" });
}

export function reinspectionFocusWalkDetails(services) {
  const current = document.querySelector('[data-ri-walk-current="true"]');
  const el = current?.querySelector("[data-rinote], [data-ridate]");
  if (el) {
    el.focus();
    el.scrollIntoView?.({ block: "center" });
  } else reinspectionFocusWalkItem(services);
}

// The item's result date is real and between the initial inspection and this visit.
export function walkResultDated(services, r, result) {
  const source = doc(r.sourceDocId),
    on = result.manualDate ? result.on : result.on || r.date;
  return services.inspection.validISO(on) && !(on < docCase(source).date) && !(on > r.date);
}

export function reinspectionWalkItemReady(services, r, id) {
  if (!reinspectionEditableWalkItem(services, r, id)) return false;
  const result = r.results[id] || {},
    intent = r.followupIntent || "undecided";
  if (!result.oc || !walkResultDated(services, r, result)) return false;
  if (result.oc === "corrected") return true;
  return !["extension", "bestInterestExtension", "citation"].includes(intent) || reinspectionDueCheck(services, result.due, r.date).ok;
}

export function reinspectionAdvanceWalk(services, r) {
  if (!editor.state.riWalk || !reinspectionEnsureWalkContext(services)) return false;
  if (
    editor.state.riWalkStage === "details" &&
    editor.state.riWalkItem &&
    !reinspectionWalkItemReady(services, r, editor.state.riWalkItem) &&
    !editor.state.riWalkSkipped.includes(editor.state.riWalkItem)
  ) {
    services.ui.toast("This item needs a valid date and, for an extension or citation, a new due date. Use Skip for now to continue.");
    reinspectionFocusWalkDetails(services);
    return false;
  }
  const next = reinspectionNextWalkItem(services, r);
  editor.state.riWalkItem = next?.id || null;
  editor.state.riWalkStage = "outcome";
  services.authoring.scheduleDraftSave();
  services.ui.render();
  reinspectionFocusWalkItem(services);
  return true;
}

export function reinspectionSkipWalkDetails(services, r) {
  if (!editor.state.riWalk || !reinspectionEnsureWalkContext(services) || editor.state.riWalkStage !== "details") return false;
  if (!editor.state.riWalkSkipped.includes(editor.state.riWalkItem)) editor.state.riWalkSkipped.push(editor.state.riWalkItem);
  services.authoring.scheduleDraftSave();
  return reinspectionAdvanceWalk(services, r);
}

export function reinspectionReturnWalkDetails(services, r) {
  if (!editor.state.riWalk || !reinspectionEnsureWalkContext(services)) return false;
  const src = doc(r.sourceDocId),
    item = src.items.find(
      (it) =>
        reinspectionEditableWalkItem(services, r, it.id) &&
        (!reinspectionWalkItemReady(services, r, it.id) || editor.state.riWalkSkipped.includes(it.id)),
    );
  if (!item) return false;
  editor.state.riWalkItem = item.id;
  editor.state.riWalkStage = ocOf(r, item.id) ? "details" : "outcome";
  editor.state.riWalkSkipped = editor.state.riWalkSkipped.filter((id) => id !== item.id);
  services.authoring.scheduleDraftSave();
  services.ui.render();
  editor.state.riWalkStage === "details" ? reinspectionFocusWalkDetails(services) : reinspectionFocusWalkItem(services);
  return true;
}

export function reinspectionPreviousWalk(services, r) {
  if (!editor.state.riWalk || !reinspectionEnsureWalkContext(services)) return false;
  const src = doc(r.sourceDocId),
    eligible = src.items.filter((i) => reinspectionEditableWalkItem(services, r, i.id));
  const ix = eligible.findIndex((i) => i.id === editor.state.riWalkItem),
    prior = eligible[ix < 0 ? eligible.length - 1 : ix - 1];
  if (!prior) return false;
  editor.state.riWalkItem = prior.id;
  editor.state.riWalkStage = ocOf(r, prior.id) ? "details" : "outcome";
  services.authoring.scheduleDraftSave();
  services.ui.render();
  editor.state.riWalkStage === "details" ? reinspectionFocusWalkDetails(services) : reinspectionFocusWalkItem(services);
  return true;
}

export const walkVisitOpen = (r) => editor.state.screen === "reinspect" && r && r.id === editor.state.reinspId && r.draft && !r.docId;

export function reinspectionEditableWalkItem(services, r, id) {
  const it = walkSourceItem(r, id);
  return !!(walkVisitOpen(r) && it && !it.withdrawn && !(r.results[id] || {}).carried);
}

// An outcome may be recorded only on an editable item, with a known outcome, inside a still-valid walk.
export function walkOutcomeRefused(services, r, id, outcome) {
  if (!reinspectionEditableWalkItem(services, r, id) || !OUTCOMES.some((o) => o.id === outcome)) return true;
  return editor.state.riWalk && (!reinspectionEnsureWalkContext(services) || !editor.state.riWalk);
}

// In a walk, the item stays open for its details or the next unanswered item comes into focus.
export function advanceWalkAfterOutcome(services, r, id) {
  if (editor.state.riWalkMode === "details") {
    editor.state.riWalkItem = id;
    editor.state.riWalkStage = "details";
  } else {
    const next = reinspectionNextWalkItem(services, r);
    editor.state.riWalkItem = (next && next.id) || null;
    editor.state.riWalkStage = "outcome";
  }
}

export function repaintAfterOutcome(services) {
  if (editor.state.riWalk) {
    services.ui.render();
    editor.state.riWalkStage === "details" ? reinspectionFocusWalkDetails(services) : reinspectionFocusWalkItem(services);
  } else services.ui.renderKeep();
}

export function reinspectionRecordReinspectionOutcome(services, id, outcome) {
  const r = reinsp(editor.state.reinspId);
  if (walkOutcomeRefused(services, r, id, outcome)) return false;
  const cur = ownValue(r.results, id) || {};
  if (cur.oc === outcome) return false;
  const before = Object.prototype.hasOwnProperty.call(r.results, id) ? clone(cur) : null;
  const result = recordedOutcomeResult(cur, outcome, r);
  if (editor.state.riWalk) editor.state.riWalkUndo = { context: reinspectionWalkIdentity(services, r), itemId: id, before, after: clone(result) };
  else editor.state.riWalkUndo = null;
  assignOwnData(r.results, { [id]: result });
  editor.state.riWalkSkipped = editor.state.riWalkSkipped.filter((x) => x !== id);
  if (editor.state.riWalk) advanceWalkAfterOutcome(services, r, id);
  workspace.DIRTY = true;
  services.authoring.scheduleDraftSave();
  repaintAfterOutcome(services);
  return true;
}

export function walkUndoUnavailable(services, r, undo) {
  return (
    !editor.state.riWalk ||
    !reinspectionEnsureWalkContext(services) ||
    !undo ||
    undo.context !== reinspectionWalkIdentity(services, r) ||
    !reinspectionEditableWalkItem(services, r, undo.itemId)
  );
}

// An untouched result returns to its earlier state; one edited since keeps its later details and loses only the outcome.
export function restoreWalkUndo(services, r, undo, current) {
  if (stableJSON(current) === stableJSON(undo.after)) {
    if (undo.before) r.results[undo.itemId] = clone(undo.before);
    else delete r.results[undo.itemId];
  } else {
    r.results[undo.itemId] = { ...clone(current), oc: undo.before?.oc || "" };
    services.ui.toast("Outcome undone; later note, date and due details were kept on this item.");
  }
}

export function reinspectionUndoWalkOutcome(services) {
  const r = reinsp(editor.state.reinspId),
    undo = editor.state.riWalkUndo;
  if (walkUndoUnavailable(services, r, undo)) return false;
  const current = r.results[undo.itemId];
  if (!current || current.oc !== undo.after.oc) {
    services.ui.toast("The outcome changed since Undo was recorded. Review the item before changing it.");
    return false;
  }
  restoreWalkUndo(services, r, undo, current);
  editor.state.riWalkUndo = null;
  editor.state.riWalkItem = undo.itemId;
  editor.state.riWalkStage = "outcome";
  workspace.DIRTY = true;
  services.authoring.scheduleDraftSave();
  services.ui.render();
  reinspectionFocusWalkItem(services);
  return true;
}
