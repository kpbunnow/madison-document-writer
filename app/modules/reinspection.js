import { editorState as editor } from "./editor_state.js";
import { DOC_TYPES } from "./document_types.js";
import { doc, doneItems, isReferredCase, kase, reinsp, unchecked, openItems, reinspFor } from "./writer_queries.js";
import { worksheetItemShown, worksheetProgressHTML, worksheetFiltersHTML, worksheetVerdictHTML, worksheetWalkHTML } from "./worksheet_html.js";
import {
  reinspectionNarrativeFor,
  reinspectionWorksheetChecks,
  reinspectionDueCheck,
  reinspectionDocFromReinspection,
} from "./reinspection_followup.js";
import { worksheetVisitHeaderHTML, worksheetBodyHTML, worksheetItemHTML, reinspectionCheckRowHTML } from "./reinspection_worksheet_html.js";
import {
  reinspectionWalkIdentity,
  reinspectionClearWalk,
  reinspectionRestoreWalkFor,
  reinspectionEnsureWalkContext,
  reinspectionNextWalkItem,
  reinspectionFocusWalkItem,
  reinspectionFocusWalkDetails,
  reinspectionWalkItemReady,
  reinspectionAdvanceWalk,
  reinspectionSkipWalkDetails,
  reinspectionReturnWalkDetails,
  reinspectionPreviousWalk,
  reinspectionEditableWalkItem,
  reinspectionRecordReinspectionOutcome,
  reinspectionUndoWalkOutcome,
} from "./reinspection_walk.js";
import {
  reinspectionAttachCheckTargets,
  reinspectionWorksheetCheckPanel,
  reinspectionHighlightOpenChecks,
  reinspectionFocusCheckTarget,
} from "./reinspection_check_targets.js";

function reinspectionScreenReinspect(services) {
  const r = reinsp(editor.state.reinspId);
  if (!r) {
    editor.state.screen = "cases";
    return services.ui.screenCases();
  }
  const k = kase(r.caseId),
    src = doc(r.sourceDocId);
  if (!src) {
    editor.state.screen = "cases";
    return services.ui.screenCases();
  }
  const srcLabel = (DOC_TYPES.find((t) => t.id === src.type) || {}).label || src.type;
  const closed = !!r.docId,
    readOnly = closed || !r.draft;
  const shown = (it) => worksheetItemShown({ r, it });
  const rows = src.items
    .filter(shown)
    .map((it) => worksheetItemHTML({ it, src, r, readOnly, dueCheck: (...args) => reinspectionDueCheck(services, ...args), services }))
    .join("");
  const done = doneItems(r).length,
    open = openItems(r).length,
    left = unchecked(r).length;
  const activeCount = src.items.filter((it) => !it.withdrawn).length;
  const recorded = activeCount - left,
    withdrawn = src.items.length - activeCount;
  const next = editor.state.riWalk ? reinspectionNextWalkItem(services, r) : null;
  const rowsShown = src.items.filter((it) => worksheetItemShown({ r, it })).length;
  const cited = openItems(r).filter((i) => (r.results[i.id] || {}).cite);
  const badDue = openItems(r).filter((i) => !reinspectionDueCheck(services, (r.results[i.id] || {}).due, r.date).ok);
  const prior = reinspFor(r.caseId).filter((x) => x.id !== r.id && x.docId);
  const referred = isReferredCase(r.caseId);
  const walkPanel = worksheetWalkHTML({
    r,
    readOnly,
    src,
    left,
    next,
    editableWalkItem: (...args) => reinspectionEditableWalkItem(services, ...args),
    walkItemReady: (...args) => reinspectionWalkItemReady(services, ...args),
  });
  const verdict = worksheetVerdictHTML({ closed, r, open, left, src, srcLabel, badDue, done, referred });

  return services.ui.shell(
    k.address,
    `${k.number} · Reinspection · working off the ${srcLabel.toLowerCase()}`,
    '<button class="btn" id="btn-savework">Save draft &amp; return to Workspace</button>',
    worksheetVisitHeaderHTML({ walkIdentity: (...args) => reinspectionWalkIdentity(services, ...args), r, srcLabel, services, src, readOnly }) +
      worksheetProgressHTML({ recorded, activeCount, left, withdrawn }) +
      worksheetFiltersHTML({ done, open, left, cited, src }) +
      worksheetBodyHTML({
        walkPanel,
        rowsShown,
        src,
        prior,
        services,
        left,
        r,
        rows,
        readOnly,
        worksheetChecks: (...args) => reinspectionWorksheetChecks(services, ...args),
        worksheetCheckPanel: (...args) => reinspectionWorksheetCheckPanel(services, ...args),
        verdict,
        closed,
      }),
  );
}

export function createReinspection(services) {
  return {
    walkIdentity: (...args) => reinspectionWalkIdentity(services, ...args),
    clearWalk: (...args) => reinspectionClearWalk(services, ...args),
    restoreWalkFor: (...args) => reinspectionRestoreWalkFor(services, ...args),
    ensureWalkContext: (...args) => reinspectionEnsureWalkContext(services, ...args),
    nextWalkItem: (...args) => reinspectionNextWalkItem(services, ...args),
    focusWalkItem: (...args) => reinspectionFocusWalkItem(services, ...args),
    walkItemReady: (...args) => reinspectionWalkItemReady(services, ...args),
    advanceWalk: (...args) => reinspectionAdvanceWalk(services, ...args),
    skipWalkDetails: (...args) => reinspectionSkipWalkDetails(services, ...args),
    returnWalkDetails: (...args) => reinspectionReturnWalkDetails(services, ...args),
    previousWalk: (...args) => reinspectionPreviousWalk(services, ...args),
    editableWalkItem: (...args) => reinspectionEditableWalkItem(services, ...args),
    recordReinspectionOutcome: (...args) => reinspectionRecordReinspectionOutcome(services, ...args),
    undoWalkOutcome: (...args) => reinspectionUndoWalkOutcome(services, ...args),
    narrativeFor: (...args) => reinspectionNarrativeFor(services, ...args),
    attachCheckTargets: (...args) => reinspectionAttachCheckTargets(services, ...args),
    worksheetChecks: (...args) => reinspectionWorksheetChecks(services, ...args),
    highlightOpenChecks: (...args) => reinspectionHighlightOpenChecks(services, ...args),
    focusCheckTarget: (...args) => reinspectionFocusCheckTarget(services, ...args),
    dueCheck: (...args) => reinspectionDueCheck(services, ...args),
    checkRowHTML: (...args) => reinspectionCheckRowHTML(services, ...args),
    screenReinspect: (...args) => reinspectionScreenReinspect(services, ...args),
    docFromReinspection: (...args) => reinspectionDocFromReinspection(services, ...args),
    focusWalkDetails: (...args) => reinspectionFocusWalkDetails(services, ...args),
    worksheetCheckPanel: (...args) => reinspectionWorksheetCheckPanel(services, ...args),
  };
}
