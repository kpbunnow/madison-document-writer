/* Accela import plan workflow (moved from accela_import.js in original order). */
import { accStatusEligible, accParcel, ACC_LABEL, accStr, hiddenRowsMessage, accNorm } from "./accela_report.js";
import { importsState as imports } from "./imports_state.js";
import { importDateRules, importedSourceWarnings, snowImportReadiness, importCaseDifferences } from "./accela_import_comparison.js";
import {
  INITIAL_EXISTS,
  strandedCase,
  issuedInspectionChronology,
  NO_CASE,
  refreshImportPending,
  importedCaseValues,
  newImportPlan,
  importedCaseFields,
  importCandidateWarnings,
  importReferralReadiness,
  importInitialReadiness,
} from "./accela_import_rules.js";
import { draftDocFor, draftReinspFor } from "./writer_queries.js";
import { inspectionUsed } from "./inspection_facts.js";
import {
  upsertImportedCase,
  refreshImportedStatus,
  clearImportReview,
  startSnowCitation,
  startImportedReinspection,
  startImportedNotice,
  accelaImportCheckShared,
} from "./accela_import_accept.js";
import { clone } from "./record_values.js";
import { workspaceState as workspace } from "./workspace_state.js";
import { editorState as editor } from "./editor_state.js";

export function selectImportCandidate({ importCandidates, c, k, accStatusEligible, p, acc }) {
  const visible = importCandidates(c, k),
    eligible = visible.filter((x) => x.selectable && accStatusEligible(x.status, x.type));
  p.candidates = visible;
  p.usedHidden = c.rows.length - visible.length;
  const current = eligible.some((x) => x.i === acc.sel) ? acc.sel : eligible.length === 1 ? eligible[0].i : null;
  if (current !== (acc.sel ?? null)) {
    acc.sel = current;
    imports.ACC_SELECTION_SERIAL++;
  }
  const row = eligible.find((x) => x.i === acc.sel) || null;
  p.row = row;
  return { visible, eligible, row };
}

export function selectImportDate({ p, k, row, snowCase, acc, services }) {
  for (const rule of importDateRules) {
    if (rule.applies({ p, k, row, snowCase, acc, services })) {
      rule.apply({ p, k, row, snowCase, acc, services });
      return;
    }
  }
}

export function existingImportWork({ k, services, p, src, row, INITIAL_EXISTS }) {
  // A used inspection is never a candidate (importCandidates), so it cannot be the selected row here.
  const unfinished = draftDocFor(k.id) || draftReinspFor(k.id) || services.unissuedVisitFor(k.id);
  if (unfinished) p.blockers.push("This case has unfinished work. Choose Continue existing case before importing another inspection.");
  else if (strandedCase(k)) {
    if (row && row.typeKey !== "initial") p.blockers.push("This case has no notice yet. Import its Initial Inspection result to start the notice.");
  } else if (!src) p.blockers.push("This case already exists. Choose Continue existing case to finish and issue its Official Notice first.");
  else if (services.caseState(k).closed)
    p.blockers.push("This case is completed. Choose Continue existing case; new observations require a new case.");
  else if (row) {
    issuedInspectionChronology({ row, p, INITIAL_EXISTS, src });
  }
}

export function importWorkReadiness({ k, p, services, src, row, INITIAL_EXISTS, NO_CASE }) {
  if (k && !p.refresh) {
    existingImportWork({ k, services, p, src, row, INITIAL_EXISTS });
  } else if (row && row.typeKey !== "initial") p.blockers.push(NO_CASE);
}

export function importPlanCase(acc, p) {
  if (!acc) {
    p.blockers.push("No report loaded");
    return null;
  }
  if (acc.errors && acc.errors.length) {
    p.blockers = acc.errors.slice();
    return null;
  }
  const c = acc.cases[acc.caseIx || 0];
  if (!c) {
    p.blockers.push("Choose a case");
    return null;
  }
  return c;
}

export function importCandidates(c, k) {
  if (!k) return c.rows;
  return c.rows.filter((row) => {
    if (refreshImportPending(k, row)) return true;
    return !inspectionUsed(k, row);
  });
}

export function acceptImportPlan(services, acc, p) {
  const row = p.row;
  const k = upsertImportedCase(services, p, importedCaseValues(p, acc));
  services.snow.imported(k, row);
  const importRule = row.rule && !row.rule.error ? clone(row.rule) : null;
  if (p.refresh && importRule) return refreshImportedStatus(services, k, p, importRule);
  clearImportReview();
  workspace.DIRTY = true;
  if (p.next === "snow") return startSnowCitation(services, k, row);
  if (p.next === "reinspect") return startImportedReinspection(services, k, row, importRule);
  if (p.next === "notice") return startImportedNotice(services, k, row, importRule);
  editor.state.screen = "cases";
  services.saveDrafts();
  services.render();
  services.toast("Case " + k.number + " updated from the Accela report");
  return k;
}

export function accelaImportPlan(services, acc) {
  const p = newImportPlan(acc);
  const c = importPlanCase(acc, p);
  if (!c) return p;
  p.c = c;
  const par = importedCaseFields({ c, accParcel, p });
  importedSourceWarnings({ c, p, ACC_LABEL, par, services });
  const k = workspace.CASES.find((x) => accStr(x.number).toUpperCase() === accStr(c.number).toUpperCase()) || null;
  p.existing = k;
  const { visible, eligible, row } = selectImportCandidate({ importCandidates, c, k, accStatusEligible, p, acc });
  const snowCase = services.snow.isCase(k) || services.snow.matchesImport(row);
  importCandidateWarnings({ row, p, eligible, visible, hiddenRowsMessage, accStatusEligible });
  selectImportDate({ p, k, row, snowCase, acc, services });
  const src = k ? services.sourceDocFor(k.id) : null;
  p.next = k && src ? "reinspect" : "notice";
  // R53 Refresh from Accela: importing the same inspection again while its draft or worksheet is unissued
  // updates the stored Accela status instead of being refused as already used.
  p.refresh = refreshImportPending(k, row);
  importWorkReadiness({ k, p, services, src, row, INITIAL_EXISTS, NO_CASE });
  importReferralReadiness({ k, p, row });
  importInitialReadiness({ k, p, row, INITIAL_EXISTS });
  p.rule = row?.rule || null;
  snowImportReadiness({ snowCase, p, k, src, services, row });
  importCaseDifferences({ k, p, services, row, c, accNorm });
  return p;
}

export async function accelaImportFromShare(services, isCurrent = () => true) {
  const acc = editor.state.acc;
  if (!acc || !acc.cases || !acc.cases.length) return;
  const caseIx = acc.caseIx || 0,
    serial = imports.LOOKUP_SERIAL;
  const active = () =>
    isCurrent() && serial === imports.LOOKUP_SERIAL && editor.state.screen === "import" && editor.state.acc === acc && (acc.caseIx || 0) === caseIx;
  if (workspace.CASEDIR?.helper) {
    await importFromHelperShare(services, acc, active);
    return;
  }
  if (!workspace.CASEDIR) return;
  if (workspace.NEEDGRANT) {
    acc.shareError = "Reconnect the shared case folder before importing.";
    return;
  }
  acc.shareError = "";
  await importFromLocalShare(services, acc, acc.cases[caseIx], active);
}

export async function importFromHelperShare(services, acc, active) {
  try {
    await accelaImportCheckShared(services, acc, active);
  } catch (e) {
    if (active()) acc.shareError = e.message;
  }
}

// The browser-granted share: the single file with this case number, if any, merged while the lookup is current.
export async function importFromLocalShare(services, acc, c, active) {
  const tail = (" - " + c.number + ".json").toLowerCase();
  const hits = (await services.listCaseFolder()).filter((f) => f.name.toLowerCase().endsWith(tail));
  if (!active()) return;
  if (hits.length > 1) {
    acc.shareError = "More than one shared file has this case number. Resolve the duplicate records before importing.";
    return;
  }
  const hit = hits[0];
  if (!hit) return;
  await mergeLocalShareFile(services, acc, hit, active);
}

export async function mergeLocalShareFile(services, acc, hit, active) {
  try {
    const f = await (await workspace.CASEDIR.getFileHandle(hit.name)).getFile();
    const text = await f.text();
    if (!active()) return;
    const keep = { screen: editor.state.screen, dirty: workspace.DIRTY, docId: editor.state.docId };
    try {
      if (!services.loadCaseFile(text)) acc.shareError = "The existing case could not be merged. Open the existing record and resolve the conflict.";
    } finally {
      editor.state.screen = keep.screen;
      workspace.DIRTY = keep.dirty;
      editor.state.docId = keep.docId;
    }
  } catch {
    if (active()) {
      acc.shareError = "The existing case file could not be read. Reconnect the share and retry.";
      services.toast(acc.shareError);
    }
  }
}
