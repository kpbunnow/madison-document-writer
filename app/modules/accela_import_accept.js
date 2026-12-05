/* Accepting an import plan and checking shared case files (moved from accela_import.js in original order). */
import { workspaceState as workspace } from "./workspace_state.js";
import { editorState as editor } from "./editor_state.js";
import { applyImportRule, sharedCaseHits } from "./accela_import_rules.js";
import { doc, draftReinspFor, draftDocFor } from "./writer_queries.js";
import { inspectionIdentity } from "./inspection_facts.js";
import { accStr } from "./accela_report.js";
import { summaryName } from "./case_file_rules.js";

// the address on file is kept: the case-file name is built from it
export function upsertImportedCase(services, p, fields) {
  const k = p.existing;
  if (k) return Object.assign(k, fields);
  const created = { id: services.uid("k"), number: p.c.number, address: p.f.address, ...fields };
  workspace.CASES.push(created);
  return created;
}

export function clearImportReview() {
  editor.state.acc = null;
  editor.WORK.acc = null;
}

export function refreshImportedStatus(services, k, p, importRule) {
  clearImportReview();
  applyImportRule(p.refresh, importRule);
  workspace.DIRTY = true;
  services.saveDrafts();
  services.render();
  services.toast("Accela status refreshed: " + importRule.status + " → " + importRule.label);
  return k;
}

export function startSnowCitation(services, k, row) {
  k.caseType = "snow-10.28";
  services.newDoc(k.id, "citation");
  const d = doc(editor.state.docId);
  d.inspDate = row.date;
  d.inspTime = row.time;
  d.importInspection = inspectionIdentity(row);
  services.snow.prepare(d);
  services.citationPricing.refresh(d);
  services.saveDrafts();
  services.render();
  return k;
}

export function startImportedReinspection(services, k, row, importRule) {
  const open = draftReinspFor(k.id);
  if (open) {
    services.startReinspection(k.id, row);
    services.saveDrafts();
    services.render();
    services.toast("Case updated — the open worksheet of " + services.fmtDate(row.date) + " is on screen");
    return k;
  }
  services.startReinspection(k.id, row);
  const worksheet = draftReinspFor(k.id);
  if (worksheet && importRule) applyImportRule(worksheet, importRule);
  services.saveDrafts();
  services.render();
  services.toast("Reinspection of " + services.fmtDate(row.date) + " opened from the Accela report");
  return k;
}

export function startImportedNotice(services, k, row, importRule) {
  const dd = draftDocFor(k.id);
  if (dd) {
    editor.state.docId = dd.id;
    editor.state.screen = "write";
    services.saveDrafts();
    services.render();
    services.toast("Case updated — its draft is on screen");
    return k;
  }
  services.newDoc(k.id, "notice");
  const created = doc(editor.state.docId);
  if (created) {
    created.importInspection = inspectionIdentity(row);
    if (importRule) applyImportRule(created, importRule);
    services.saveDrafts();
  }
  return k;
}

export async function accelaImportCheckShared(services, acc, isCurrent = () => true) {
  const number = accStr(acc.cases[acc.caseIx || 0].number).toUpperCase();
  const listing = await services.helperJSON("/cases/list");
  if (!isCurrent()) return false;
  const hits = sharedCaseHits(listing, number);
  checkLocalCaseNumbers(number);
  if (hits.length) {
    const result = await services.helperJSON("/cases/open?name=" + encodeURIComponent(hits[0].name));
    if (!isCurrent()) return false;
    mergeSharedCaseFile(services, result, number);
  }
  acc.shareError = "";
  return true;
}

export function checkLocalCaseNumbers(number) {
  const locals = workspace.CASES.filter((k) => accStr(k.number).toUpperCase() === number);
  if (locals.length > 1 || locals.some((k) => k.number !== number))
    throw new Error("The local workspace has duplicate or differently capitalized case numbers. Resolve the existing record before importing.");
}

// Merges the opened shared case into the workspace without changing the screen, document or unsaved state.
export function mergeSharedCaseFile(services, result, number) {
  if (accStr(result.file?.case?.number).toUpperCase() !== number)
    throw new Error("The shared filename and case number disagree. The existing record has been kept.");
  const keep = { screen: editor.state.screen, docId: editor.state.docId, dirty: workspace.DIRTY };
  let loaded;
  try {
    loaded = services.loadCaseFile(JSON.stringify(result.file));
  } finally {
    editor.state.screen = keep.screen;
    editor.state.docId = keep.docId;
    workspace.DIRTY = keep.dirty;
  }
  if (!loaded) throw new Error("The existing shared case could not be merged. Resolve the case-file or local-edit conflict before importing.");
  services.COMMITTED.set(summaryName(result.file.case), result);
}
