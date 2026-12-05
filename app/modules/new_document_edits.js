/* New-document field edits and draft-state refresh (moved from new_documents.js in original order). */
import { editorState as editor } from "./editor_state.js";
import { clone } from "./record_values.js";
import {
  firstVisitAuthoringVersion,
  requireDated,
  specialFieldEffects,
  rememberVisitActionDetails,
  STRUCTURAL_SPECIAL_FIELDS,
  syncAffected,
  newDocCacheDetails,
} from "./new_document_rules.js";
import { datedExtension, alignedExtension, simplifiedBestInterest } from "./document_rules.js";
import { checkAttr } from "./presentation_format.js";
import { scope, selected, NARRATIVE_BUILDERS, narrativeParagraphs, itemReferenceParagraphs, closingParagraphs } from "./special_document_body.js";

export function editCaseActionChoice(services, refreshControls, el) {
  if (el.dataset.caseActionGroup) {
    editor.WORK.currentAction.group = el.dataset.caseActionGroup;
    editor.WORK.currentAction.type = "";
    services.saveDrafts();
    refreshControls(el);
    return true;
  }
  if (el.dataset.caseActionType) {
    editor.WORK.currentAction.type = el.dataset.caseActionType;
    services.saveDrafts();
    refreshControls(el);
    return true;
  }
  return false;
}

export function editServiceEvidenceField(services, el, d) {
  if (el.dataset.serviceField && d) {
    const key = "service:" + d.id;
    editor.WORK.recordForms[key] = editor.WORK.recordForms[key] || {};
    editor.WORK.recordForms[key][el.dataset.serviceField] = el.value;
    services.scheduleDraftSave();
    return true;
  }
  return false;
}

export function editVisitActionChoice(services, refreshControls, el, r) {
  if (el.dataset.actionGroup && r) {
    r.actionGroup = el.dataset.actionGroup;
    r.followupIntent = "";
    editor.WORK.actionChoices = editor.WORK.actionChoices || {};
    editor.WORK.actionChoices[r.id] = { intent: "", group: r.actionGroup };
    services.saveDrafts();
    refreshControls(el);
    return true;
  }
  if (el.dataset.actionType && r) {
    r.followupIntent = el.dataset.actionType;
    editor.WORK.actionChoices = editor.WORK.actionChoices || {};
    editor.WORK.actionChoices[r.id] = { intent: r.followupIntent, group: r.actionGroup };
    services.saveDrafts();
    refreshControls(el);
    return true;
  }
  return false;
}

export function editCaseAndVisitSelection(services, refreshControls, el, d, r) {
  return (
    editCaseActionChoice(services, refreshControls, el) ||
    editServiceEvidenceField(services, el, d) ||
    editVisitActionChoice(services, refreshControls, el, r)
  );
}

export function switchAdministrativeFamily(services, refreshControls, restoreDues, el, d) {
  if (el.dataset.special === "administrativeType" && d && d.draft) {
    d.selectionCache = d.selectionCache || {};
    d.selectionCache[d.type] = clone(d.special || {});
    // Switching families never adopts the simplified Best Interest format; that remains an explicit choice.
    d.authoringCache = d.authoringCache || {};
    d.authoringCache[d.type] = d.authoringVersion;
    d.items.forEach((i) => (i.due = d.special?.originalDues?.[i.no] ?? i.due));
    d.type = el.value;
    // A family already visited keeps its own version, so an older Best Interest draft never silently adopts the
    // signer-free format. A first visit uses the R61 defaults on the dated model; older drafts keep their version.
    // R62: an authoring-16 draft stays on the all-item model in both families.
    d.authoringVersion = d.authoringCache[d.type] ?? firstVisitAuthoringVersion(d);
    d.special = clone(d.selectionCache[d.type] || { originalDues: Object.fromEntries(d.items.map((i) => [i.no, i.due || ""])) });
    if (datedExtension(d)) requireDated(d.type, d.special, d.authoringVersion);
    restoreDues(d);
    services.saveDrafts();
    refreshControls(el);
    return true;
  }
  return false;
}

export function clearSpecialReview(s, k) {
  if (k !== "reviewed") {
    s.reviewed = false;
    const box = document.querySelector('[data-special="reviewed"]');
    if (box) box.checked = false;
  }
}

export function editScopedSpecialField({ services, refreshControls, restoreDues, specialBody, ev, el, d, s }) {
  if (!el.dataset.special) return false;
  const k = el.dataset.special;
  clearSpecialReview(s, k);
  s[k] = el.type === "checkbox" ? el.checked : el.value;
  specialFieldEffects({ restoreDues, specialBody, d, s, k });
  rememberVisitActionDetails(d, s);
  services.scheduleDraftSave();
  if (ev.type === "change" && STRUCTURAL_SPECIAL_FIELDS.includes(k)) {
    refreshControls(el);
  } else services.refreshSheet();
  return true;
}

export function editScopedSpecialItem({ services, refreshControls, restoreDues, invalidateSafety, cacheDetails, el, d, s }) {
  if (el.dataset.specialItem) {
    s.reviewed = false;
    const box = document.querySelector('[data-special="reviewed"]');
    if (box) box.checked = false;
    const no = el.dataset.specialItem;
    s.affected = s.affected || [];
    s.affected = el.checked ? [...new Set([...s.affected, no])] : s.affected.filter((x) => x !== no);
    restoreDues(d);
    invalidateSafety(d);
    cacheDetails(d);
    services.saveDrafts();
    refreshControls(el);
    return true;
  }
  return false;
}

// Repaint after a details edit, keeping the details panel open and focus on the edited control.
export function newDocRefreshControls(services, el) {
  const attr = [...el.attributes].find((a) => a.name.startsWith("data-")),
    selector = attr ? "[" + attr.name + '="' + checkAttr(attr.value) + '"]' : null,
    wasOpen = !!document.querySelector("#r26-details details[open]");
  services.renderKeep();
  if (wasOpen) {
    const details = document.querySelector("#r26-details details");
    if (details) details.open = true;
  }
  if (selector) document.querySelector(selector)?.focus({ preventScroll: true });
}

// The printed narrative of a Best Interest, Vacancy or other special document.
export function newDocSpecialBody(services, date, d) {
  syncAffected(d);
  const s = d.special || {},
    type = d.type,
    at = services.inspAt(d),
    address = scope(d, s),
    items = selected(d, s);
  const refs = items.map((i) => i.no).join(", ") || "◯";
  const context = { d, s, type, at, address, items, refs, date };
  const build = NARRATIVE_BUILDERS.find(([applies]) => applies(context));
  const paras = build ? build[1](context) : [];
  if (alignedExtension(d)) return narrativeParagraphs(paras);
  itemReferenceParagraphs(context, paras);
  closingParagraphs(context, paras);
  return narrativeParagraphs(paras);
}

// Editing items clears a simplified Best Interest no-safety confirmation.
export function newDocInvalidateSafety(d) {
  if (simplifiedBestInterest(d)) {
    (d.special ||= {}).noSafety = false;
    const box = document.querySelector('[data-special="noSafety"]');
    if (box) box.checked = false;
  }
  if (d.selectionCache?.bestInterestExtension) d.selectionCache.bestInterestExtension.noSafety = false;
}

// Changed items clear the item review confirmation everywhere it is kept.
export function newDocInvalidateItemReview(d) {
  newDocInvalidateSafety(d);
  const s = d.special || (d.special = {});
  s.reviewed = false;
  document.querySelectorAll('[data-special="reviewed"]').forEach((box) => (box.checked = false));
  Object.values(d.selectionCache || {}).forEach((details) => (details.reviewed = false));
  if (d.selectionCache?.[d.type]) d.selectionCache[d.type] = clone(s);
  newDocCacheDetails(d);
}

// A changed extended due date for one item.
export function newDocSetSpecialDue(services, d, item, value) {
  const s = d.special || (d.special = {});
  if (item) {
    item.due = value;
    s.extendedDues = s.extendedDues || {};
    s.extendedDues[item.no] = value;
    document.querySelectorAll('[data-special-due="' + checkAttr(String(item.no)) + '"]').forEach((input) => (input.value = value));
  }
  newDocInvalidateItemReview(d);
  services.scheduleDraftSave();
  services.refreshSheet();
}
