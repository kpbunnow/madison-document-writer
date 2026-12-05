/* Accela case lookup, selection and confirmation (moved from accela_import.js in original order). */
import { html, raw } from "./screen_html.js";
import { importsState as imports } from "./imports_state.js";
import { editorState as editor } from "./editor_state.js";
import { accStr, accStatusEligible } from "./accela_report.js";
import { validCaseNumber } from "../assets/shared.js";
import { acceptImportPlan, accelaImportFromShare, accelaImportPlan } from "./accela_import_plan.js";
import { stableJSON, caseDetails, clone } from "./record_values.js";
import { docsFor, reinspFor, eventsFor } from "./writer_queries.js";
import { requestCase, sqlReport, lookupFailureMessage, liveSource } from "./accela_import_rules.js";
import { accelaImportCheckShared } from "./accela_import_accept.js";
import { workspaceState as workspace } from "./workspace_state.js";

export function lookupCard() {
  return html`<div class="card lookup-card"><div class="card-h"><h2>Find Case Inspections</h2><span class="pill">City database</span></div><div class="card-b">\n  <p>Enter the case number to retrieve its property, owner and inspection details.</p>\n  <form id="lookup-form" class="lookup-row" aria-busy="${raw(imports.LOOKUP_BUSY)}">\n    <label class="f"><span>Case number</span><input type="text" id="lookup-number" maxlength="80" autocomplete="off" spellcheck="false" placeholder="CB2026-000-00000" value="${editor.WORK.entry["lookup-number"] || ""}" ${raw(imports.LOOKUP_BUSY ? "readonly" : "")}></label>\n    <button class="btn btn-primary" type="submit" ${raw(imports.LOOKUP_BUSY ? "disabled" : "")}>${raw(imports.LOOKUP_BUSY ? "Finding inspection…" : "Find Case Inspections")}</button>\n    ${raw(
    "".concat(
      imports.LOOKUP_BUSY
        ? '<button class="btn" type="button" id="lookup-cancel">Cancel lookup</button>'
        : !editor.state.acc
          ? '<button class="btn" type="button" id="acc-cancel">Clear search</button>'
          : "",
    ),
  )}\n  </form>\n  <p class="hint">Uses your Windows account. The available inspections open in a window: review the inspection, then confirm the import, or choose Exit to return. Your search and review can be saved for later.</p>\n  </div></div>`;
}

/* Direct lookup phases. Each takes the owner's `services` and runs in the order the single lookup used to. */
export function beginLookup(services) {
  if (imports.LOOKUP_BUSY) return null;
  services.captureWork();
  const number = accStr(editor.WORK.entry["lookup-number"]).toUpperCase();
  editor.WORK.entry["lookup-number"] = number;
  if (!validCaseNumber(number)) {
    imports.LOOKUP_ERROR = "Enter a complete case number using letters, numbers and hyphens.";
    services.render();
    return null;
  }
  imports.LOOKUP_ERROR = "";
  imports.LOOKUP_BUSY = true;
  const serial = ++imports.LOOKUP_SERIAL;
  const controller = new AbortController();
  imports.LOOKUP_CONTROLLER = controller;
  const active = () => serial === imports.LOOKUP_SERIAL && editor.state.screen === "import";
  services.render();
  const timer = setTimeout(() => controller.abort(), 45000);
  return { number, serial, controller, active, timer };
}

export async function endLookup(services, serial, timer) {
  clearTimeout(timer);
  if (serial !== imports.LOOKUP_SERIAL) return;
  imports.LOOKUP_BUSY = false;
  imports.LOOKUP_CONTROLLER = null;
  await services.saveDrafts();
  services.render();
}

export function accelaImportBaseAccept(services) {
  const acc = editor.state.acc,
    p = accelaImportPlanWithShare(services, acc);
  // the guard is here, not only on the button
  if (p.blockers.length) {
    services.toast(p.blockers[0]);
    services.render();
    return null;
  }
  return acceptImportPlan(services, acc, p);
}

export function accelaImportSignature(services, acc) {
  const p = accelaImportPlanWithShare(services, acc);
  return stableJSON({
    caseNumber: p.c?.number,
    documents: p.existing ? docsFor(p.existing.id) : [],
    visits: p.existing ? reinspFor(p.existing.id) : [],
    sel: acc.sel,
    date: p.date,
    time: p.time,
    next: p.next,
    existing: p.existing ? caseDetails(p.existing) : null,
    diff: p.diff,
    blockers: p.blockers,
    warnings: p.warnings,
    head: p.existing ? eventsFor(p.existing.id) : [],
  });
}

export function accelaImportCanOpen(services, acc) {
  const p = accelaImportPlanWithShare(services, acc),
    c = acc.cases[0];
  // R37: a Record Category of "Snow Removal" advances a new case directly to the 10.28 snow citation draft.
  return (
    !p.existing &&
    (p.next === "notice" || (p.next === "snow" && services.snow.matchesImport(p.row))) &&
    !p.blockers.length &&
    !p.warnings.length &&
    c.rows.filter((r) => r.selectable && accStatusEligible(r.status, r.type)).length === 1 &&
    p.row?.typeKey === "initial" &&
    accStatusEligible(p.row.status, p.row.type)
  );
}

// Shows the retrieved case, or accepts it directly when it is a single eligible new case.

export async function accelaImportOpenResult(services, acc, active) {
  editor.state.acc = acc;
  editor.WORK.acc = clone(acc);
  if (!(await services.saveDrafts()))
    throw new Error("Case retrieved, but this device could not save the review. Keep the page open or download a workspace backup.");
  // Every result opens in the import window for review; nothing is imported until the inspector confirms it.
  if (active())
    services.toast(
      accelaImportCanOpen(services, acc)
        ? "One inspection is available — review it and confirm the import"
        : "Case retrieved — review the inspection and details",
    );
}

// The looked-up case report, or null when the lookup is no longer current.
export async function fetchCaseReport(services, number, controller, active) {
  if (!(await services.saveDrafts()))
    throw new Error("Your search could not be saved on this device. Keep this screen open or download a workspace backup.");
  if (!active()) return null;
  const { response, result } = await requestCase(number, controller);
  if (!active()) return null;
  if (!response.ok || !result.ok) throw new Error(result.error || "The case lookup could not be completed.");
  return sqlReport(result, number);
}

// A shared-record problem is shown on the review; false only when the lookup stopped being current.
export async function checkRetrievedShare(services, acc, active) {
  try {
    if (!(await accelaImportCheckShared(services, acc, active))) return false;
  } catch (e) {
    acc.shareError = e.message;
  }
  return true;
}

export async function accelaImportFind(services) {
  const lookup = beginLookup(services);
  if (!lookup) return;
  const { number, serial, controller, active, timer } = lookup;
  try {
    const acc = await fetchCaseReport(services, number, controller, active);
    if (!acc || !active()) return;
    if (!(await checkRetrievedShare(services, acc, active))) return;
    if (!active()) return;
    await accelaImportOpenResult(services, acc, active);
  } catch (error) {
    if (active()) imports.LOOKUP_ERROR = lookupFailureMessage(error);
  } finally {
    await endLookup(services, serial, timer);
  }
}

/* R59: any eligible listed candidate of the current case can be chosen. R62: an inspection already used on the
 case is not listed, so it cannot be chosen. Each change bumps the selection token. */

export function accelaImportSelect(services, index) {
  const acc = editor.state.acc,
    c = acc?.cases?.[acc.caseIx || 0];
  if (
    !c ||
    !(accelaImportPlanWithShare(services, acc).candidates || []).some((r) => r.i === index && r.selectable && accStatusEligible(r.status, r.type))
  )
    return false;
  acc.sel = index;
  imports.ACC_SELECTION_SERIAL++;
  return true;
}

export async function accelaImportConfirm(services, LOOKUP_READY) {
  const acc = editor.state.acc;
  if (imports.LOOKUP_BUSY || !acc) return;
  imports.LOOKUP_ERROR = "";
  acc.shareError = "";
  const before = accelaImportSignature(services, acc);
  imports.LOOKUP_BUSY = true;
  const serial = ++imports.LOOKUP_SERIAL,
    selection = imports.ACC_SELECTION_SERIAL,
    selected = acc.sel;
  // A shared-record result started for an earlier selection never confirms the current one.
  const sameSelection = () => selection === imports.ACC_SELECTION_SERIAL && acc.sel === selected;
  const active = () => serial === imports.LOOKUP_SERIAL && editor.state.screen === "import" && editor.state.acc === acc && sameSelection();
  services.render();
  try {
    if (!(await confirmSharedRecord(services, acc, active)) || !active()) return;
    if (before !== accelaImportSignature(services, acc)) {
      services.toast("The shared record changed. Review the refreshed details and confirm again.");
      return;
    }
    LOOKUP_READY.add(acc);
    try {
      accelaImportAccept(services, LOOKUP_READY);
    } finally {
      LOOKUP_READY.delete(acc);
    }
  } catch (e) {
    if (active()) acc.shareError = e.message;
  } finally {
    await finishImportConfirm(services, acc, serial, sameSelection);
  }
}

// Rechecks the shared record (helper or browser-granted share); false when the confirmation is no longer current.
export async function confirmSharedRecord(services, acc, active) {
  if (workspace.CASEDIR?.helper || liveSource(acc.source)) return (await accelaImportCheckShared(services, acc, active)) && active();
  await accelaImportFromShare(services, active);
  return active();
}

export async function finishImportConfirm(services, acc, serial, sameSelection) {
  if (serial !== imports.LOOKUP_SERIAL) return;
  imports.LOOKUP_BUSY = false;
  if (!sameSelection() && editor.state.acc === acc) services.toast("The selected inspection changed. Review it and confirm again.");
  await services.saveDrafts();
  services.render();
}

export function accelaImportPlanWithShare(services, acc) {
  const p = accelaImportPlan(services, acc);
  if (acc) {
    if (acc.shareError) p.blockers.push(acc.shareError);
    if (p.existing && docsFor(p.existing.id).some((d) => d.pendingIssue || d.pendingAmendment))
      p.blockers.push("Confirm the pending document save on this case before importing new details.");
  }
  return p;
}

export function accelaImportAccept(services, LOOKUP_READY) {
  if ((liveSource(editor.state.acc?.source) || workspace.CASEDIR?.helper) && !LOOKUP_READY.has(editor.state.acc)) {
    services.toast("Check the shared record before confirming this lookup.");
    return null;
  }
  const direct = liveSource(editor.state.acc?.source);
  const result = accelaImportBaseAccept(services);
  if (result && direct) {
    delete editor.WORK.entry["lookup-number"];
    services.scheduleDraftSave();
  }
  return result;
}
