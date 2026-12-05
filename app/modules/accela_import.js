import { editorState as editor } from "./editor_state.js";
import { draftDocFor, draftReinspFor, kase } from "./writer_queries.js";
import {
  ACC_COLS,
  ACC_REQUIRED,
  ACC_LABEL,
  inspectionKind,
  statusRule,
  hiddenImportRow,
  accStatusEligible,
  ACC_CASEFIELDS,
  accStr,
  accNorm,
  accHM,
  accTime,
  accInspector,
  SQL_COLUMNS,
  accSerial,
  accWhen,
  accParcel,
  accelaTable,
} from "./accela_report.js";
import { html, raw } from "./screen_html.js";
import { applyImportRule, cancelCaseLookup, sqlReport, SINGLE_INSPECTION, SAVE_WORK } from "./accela_import_rules.js";
import { accelaImportCheckShared } from "./accela_import_accept.js";
import { accelaImportPlan, accelaImportFromShare } from "./accela_import_plan.js";
import { importPanelHTML, importDialogOpen, importDialogHTML } from "./accela_import_panels.js";
import {
  lookupCard,
  accelaImportPlanWithShare,
  accelaImportCanOpen,
  accelaImportFind,
  accelaImportSignature,
  accelaImportSelect,
  accelaImportBaseAccept,
  accelaImportAccept,
  accelaImportConfirm,
} from "./accela_import_lookup.js";

function accelaImportPanelHTML(services) {
  const acc = editor.state.acc;
  return importPanelHTML(services, acc, accelaImportPlanWithShare(services, acc));
}

// The import window is drawn in the page's dialog layer (overlay), above the Import inspection screen.

function accelaImportWindowHTML(services) {
  return importDialogHTML(() => (accelaImportCanOpen(services, editor.state.acc) ? SINGLE_INSPECTION : "") + accelaImportPanelHTML(services));
}

function accelaImportScreen(services, before = "") {
  const caseTypeChoice = html`<label class="f no-print"><span>Case workflow for a new case</span><select id="new-case-type"><option value="">Standard code violation</option><option value="snow-10.28" ${raw(editor.WORK.entry?.["new-case-type"] === "snow-10.28" ? "selected" : "")}>Snow removal (MGO 10.28)</option></select></label>`;
  return services.shell(
    "Import inspection",
    "Bring in case details",
    importDialogOpen() ? "" : SAVE_WORK, // while the import window is open it carries this action
    html`<div style="max-width:980px">\n      ${raw(before)}\n      ${raw(lookupCard())}\n      <details class="import-workflow"><summary>New-case workflow</summary>${raw(caseTypeChoice)}<p class="hint">Snow Removal records select the snow workflow automatically. Use this setting only when the source does not identify the workflow.</p></details>\n      </div>`,
  );
}

function accelaImportWorkspace(services, cid) {
  const k = kase(cid);
  if (!k) return;
  cancelCaseLookup();
  services.captureWork();
  services.preflightCase(cid, "continue existing case", () => {
    const draft = draftDocFor(cid),
      visit = draftReinspFor(cid) || services.unissuedVisitFor(cid),
      current = services.sourceDocFor(cid);
    editor.state.modal = null;
    editor.state.picker = false;
    if (draft) {
      editor.state.docId = draft.id;
      editor.state.screen = "write";
    } else if (visit) {
      editor.state.reinspId = visit.id;
      editor.state.screen = "reinspect";
    } else if (current) {
      editor.state.docId = current.id;
      editor.state.screen = "write";
    } else {
      editor.state.screen = "cases";
      // Workspace lists every case; issuedCase marks this one so it stands out.
      editor.state.issuedCase = k.id;
    }
    services.saveDrafts();
    services.render();
  });
}

export function createAccelaImport(services) {
  /* Accela inspection import: report columns, type/status rules, report parsing, import candidates,
   the review plan and panel, the live case report lookup and acceptance. */

  const LOOKUP_READY = new WeakSet();
  // The import operations are module functions below; this owner binds its services and lookup-ready set.
  const baseLookupPlan = (...args) => accelaImportPlan(services, ...args);
  const accelaFromShare = (...args) => accelaImportFromShare(services, ...args);
  const baseLookupAccept = (...args) => accelaImportBaseAccept(services, ...args);
  const accelaPanel = (...args) => accelaImportPanelHTML(services, ...args);
  const importWindowHTML = (...args) => accelaImportWindowHTML(services, ...args);
  const screenImport = (...args) => accelaImportScreen(services, ...args);
  const openImportWorkspace = (...args) => accelaImportWorkspace(services, ...args);
  const checkLookupShared = (...args) => accelaImportCheckShared(services, ...args);
  const lookupPlanSignature = (...args) => accelaImportSignature(services, ...args);
  const lookupCanOpen = (...args) => accelaImportCanOpen(services, ...args);
  const findDatabaseCase = (...args) => accelaImportFind(services, ...args);
  const selectImportInspection = (...args) => accelaImportSelect(services, ...args);
  const confirmDatabaseCase = (...args) => accelaImportConfirm(services, LOOKUP_READY, ...args);
  const accelaPlan = (...args) => accelaImportPlanWithShare(services, ...args);
  const acceptAccela = (...args) => accelaImportAccept(services, LOOKUP_READY, ...args);
  return {
    ACC_COLS,
    ACC_REQUIRED,
    ACC_LABEL,
    inspectionKind,
    statusRule,
    hiddenImportRow,
    accStatusEligible,
    ACC_CASEFIELDS,
    accStr,
    accNorm,
    accTime,
    accInspector,
    LOOKUP_READY,
    SQL_COLUMNS,
    accelaTable,
    baseLookupPlan,
    accelaFromShare,
    baseLookupAccept,
    screenImport,
    importWindowHTML,
    openImportWorkspace,
    lookupCard,
    cancelCaseLookup,
    checkLookupShared,
    findDatabaseCase,
    selectImportInspection,
    confirmDatabaseCase,
    accelaPlan,
    acceptAccela,
    accHM,
    accSerial,
    accWhen,
    accParcel,
    applyImportRule,
    accelaPanel,
    sqlReport,
    lookupPlanSignature,
    lookupCanOpen,
  };
}
