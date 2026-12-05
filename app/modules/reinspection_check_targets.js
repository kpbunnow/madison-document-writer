/* Reinspection check targets: attach, highlight and focus (moved from reinspection.js in original order). */
import { dueItems, itemLibraryKey } from "./document_rules.js";
import { itemSelector, checkAttr, checkTarget } from "./presentation_format.js";
import { attachCitationCheckTargets, attachIdentityCheckTargets } from "./reinspection_rules.js";
import { recordDay } from "../assets/shared.js";
import { docCase, reinsp, doc } from "./writer_queries.js";
import { editorState as editor } from "./editor_state.js";
import { isLLC } from "./mailing_rules.js";
import { worksheetCheckPanelHTML, reinspectionCheckRowHTML } from "./reinspection_worksheet_html.js";
import { reinspectionWorksheetChecks } from "./reinspection_followup.js";
import { reinspectionClearWalk } from "./reinspection_walk.js";

export function attachContentCheckTargets(services, d, t, add, visit) {
  if (/mailing date|mailed date/.test(t)) add('[data-doc="mailed"]', "Mailed date");
  else if (/inspection|outcome|result date|compliance date|marked corrected/.test(t) && d.fromReinspId && !d.correction) visit();
  else if (/inspection date/.test(t)) add(d.inspDate !== undefined ? '[data-doc="inspDate"]' : '[data-case="date"]', "Inspection date");
  else if (/three distinct due dates/.test(t)) dueItems(d).forEach((i) => add(itemSelector(i.id, "due"), "Item " + i.no + " due date"));
  else if (/duplicate items|only once/.test(t)) d.items.forEach((i) => add('[data-del="' + checkAttr(i.id) + '"]', "Item " + i.no));
  else if (/citation|deposit|court|officer/.test(t)) attachCitationCheckTargets(d, t, add);
  else attachItemStateCheckTargets(services, d, t, add);
}

export function attachItemStateCheckTargets(services, d, t, add) {
  if (/withdrawn item needs/.test(t))
    d.items
      .filter((i) => i.withdrawn && String(i.withdrawalReason || "").trim().length < 10)
      .forEach((i) => add('[data-withdraw="' + checkAttr(i.id) + '"]', "Item " + i.no + " withdrawal reason"));
  else if (/compliance dates/.test(t))
    d.items
      .filter((i) => i.done && !i.withdrawn && (!services.inspection.validISO(i.doneOn) || i.doneOn > recordDay(today) || i.doneOn < docCase(d).date))
      .forEach((i) => add(itemSelector(i.id, "doneOn"), "Item " + i.no + " compliance date"));
}

export function focusRecipientCheckTarget(services, d, target) {
  const k = d && docCase(d);
  if (!k) return;
  editor.state.ccProblem = services.authoring.validateAndStandardizeAddresses(k, d.type === "citation" && isLLC(k), false);
  editor.state.modal = "cc";
  services.ui.render();
  const parts = target.action.split(":");
  const exact = parts[1] === "agent" ? '[data-agent="' + parts[3] + '"]' : '[data-cc="' + parts[2] + "|" + parts[3] + '"]';
  const field = document.querySelector(editor.state.ccProblem?.selector || exact);
  field?.focus();
  field?.scrollIntoView?.({ block: "center" });
  return;
}

export function focusAdministrativeCheckTarget(services, d, target) {
  if (target.action === "workspace") {
    services.inspection.openImportWorkspace(d?.caseId || reinsp(editor.state.reinspId)?.caseId);
    return true;
  }
  if (target.action === "catalog") {
    editor.state.screen = "library";
    editor.state.languageMode = "admin";
    editor.state.catalogAdminStatus = "review";
    const it = doc(editor.state.docId)?.items.find((i) => i.id === target.itemId);
    if (it) editor.state.catalogAdminKey = itemLibraryKey(it);
    services.ui.render();
    return true;
  }
  if (target.action?.startsWith("recipient:")) {
    focusRecipientCheckTarget(services, d, target);
    return true;
  }
  return false;
}

export function reinspectionAttachCheckTargets(services, d, c) {
  if (c.ok || c.targets?.length) return c;
  const t = c.t.toLowerCase(),
    targets = [],
    add = (s, l, a) => targets.push(checkTarget(s, l, a));
  const visit = () => add("#btn-editvisit", "Review inspection", "visit");
  // The parcel comes only from the Accela import; its check names that correction instead of a field.
  if (/parcel/.test(t)) return c;
  if (!attachIdentityCheckTargets(d, t, add)) attachContentCheckTargets(services, d, t, add, visit);
  // Record conflicts have no editable field. Direct the inspector to the existing case.
  if (!targets.length) add('[data-nav="cases"]', "Open case in Workspace", "workspace");
  return { ...c, targets };
}

export function reinspectionWorksheetCheckPanel(services, r) {
  return worksheetCheckPanelHTML(reinspectionWorksheetChecks(services, r), (...args) => reinspectionCheckRowHTML(services, ...args));
}

export function reinspectionHighlightOpenChecks(services) {
  document.querySelectorAll(".check-open").forEach((el) => {
    el.classList.remove("check-open");
    el.removeAttribute("data-open-check");
    if (el.dataset.checkDesc) {
      el.removeAttribute("data-check-desc");
      el.removeAttribute("aria-describedby");
    }
    el.removeAttribute("aria-invalid");
  });
  const d = doc(editor.state.docId),
    r = reinsp(editor.state.reinspId);
  const list =
    editor.state.screen === "write" && d && !services.inspection.isLocked(d)
      ? services.inspection.checks(d)
      : editor.state.screen === "reinspect" && r && r.draft && !r.docId
        ? reinspectionWorksheetChecks(services, r)
        : [];
  list.forEach((c, ix) => {
    if (c.ok) return;
    (c.targets || []).forEach((t) => {
      if (t.action && !["contacts"].includes(t.action) && !t.action.startsWith("recipient:")) return;
      document.querySelectorAll(t.selector).forEach((el) => {
        el.classList.add("check-open");
        el.setAttribute("data-open-check", c.t);
        const id =
          (editor.state.screen === "write" && !editor.state.modal ? "editor-" : "") +
          "check-msg-" +
          (editor.state.screen === "reinspect" ? "visit" : "doc") +
          "-" +
          ix;
        if (document.getElementById(id) && !el.getAttribute("aria-describedby")) {
          el.setAttribute("aria-describedby", id);
          el.dataset.checkDesc = id;
        }
        if (!c.soft) el.setAttribute("aria-invalid", "true");
      });
    });
  });
}

export function reinspectionFocusCheckTarget(services, target, message) {
  const d = doc(editor.state.docId);
  services.inspection.captureWork();
  editor.state.modal = null;
  editor.state.picker = false;
  if (focusAdministrativeCheckTarget(services, d, target)) return;
  if (target.action === "visit") {
    target = worksheetVisitCheckTarget(services, d);
    if (!target) return;
  } else showCheckTargetScreen(services, target);
  if (target.action === "guidance") {
    services.ui.toast(message);
    return;
  }
  revealCheckTarget(services, target, message);
}

// Returns to the recorded visit's worksheet and targets its first blocking check; null when there is none to open.
export function worksheetVisitCheckTarget(services, d) {
  if (!d || !services.inspection.returnToWorksheet(d)) {
    services.ui.toast("Open the existing case in Workspace to review its recorded inspection.");
    return null;
  }
  const r = reinsp(editor.state.reinspId);
  editor.state.riFilter = "";
  reinspectionClearWalk(services);
  editor.WORK.walk = null;
  services.ui.render();
  const check = reinspectionWorksheetChecks(services, r).find((c) => !c.soft) || reinspectionWorksheetChecks(services, r)[0];
  return check?.targets[0] || checkTarget("#ri-date", "Reinspection date");
}

export function showCheckTargetScreen(services, target) {
  if (editor.state.screen === "reinspect") {
    editor.state.riFilter = "";
    reinspectionClearWalk(services);
    editor.WORK.walk = null;
  }
  if (target.action === "contacts") editor.state.modal = "cc";
  services.ui.render();
}

export function revealCheckTarget(services, target, message) {
  const el = document.querySelector(target.selector);
  if (!el) {
    services.ui.toast(message + " Open the existing case to review the retained record.");
    return;
  }
  for (let parent = el.parentElement; parent; parent = parent.parentElement) if (parent.tagName === "DETAILS") parent.open = true;
  el.classList.add("check-focus");
  el.setAttribute("tabindex", el.getAttribute("tabindex") || "0");
  el.scrollIntoView?.({ behavior: "smooth", block: "center" });
  el.focus({ preventScroll: true });
  setTimeout(() => el.classList.remove("check-focus"), 2200);
}
