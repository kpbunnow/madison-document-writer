import { citationOnlyClosed, citationOnlyItem } from "./citation_disposition.js";
import { continuingItemsForVisits } from "./case_projection.js";
import { workspaceState as workspace } from "./workspace_state.js";
import { editorState as editor } from "./editor_state.js";
import { inspectionIdentity } from "./inspection_facts.js";
import { recordDay } from "../assets/shared.js";
import { draftDocFor, draftReinspFor, kase, recordHead, reinspFor } from "./writer_queries.js";

function refreshImportedVisit(open, importedRow) {
  if (importedRow) {
    const oldDate = open.date;
    open.date = importedRow.date;
    open.time = importedRow.time || "";
    open.inspectorId = importedRow.inspectorId || open.inspectorId;
    open.importInspection = inspectionIdentity(importedRow);
    Object.values(open.results || {}).forEach((res) => {
      if (!res.carried && !res.manualDate && (!res.on || res.on === oldDate)) res.on = open.date;
    });
  }
}

function carriedResult(it) {
  const oc = it.withdrawn ? "withdrawn" : citationOnlyItem(it) ? "none" : it.done ? "corrected" : "";
  return oc ? { oc, on: citationOnlyItem(it) ? "" : it.doneOn || "", due: "", note: "", cite: false, carried: true } : null;
}

export function createReinspectionEntry(services) {
  function startRefusal(cid) {
    if (services.snow.isCase(kase(cid)))
      return "Snow cases cite each inspection directly; import the next snow inspection instead of creating a reinspection.";
    if (services.recordIntegrity.blocked(cid)) return "This record was changed outside the program. Read-only.";
    return "";
  }

  function openDraftDocument(doc, message) {
    editor.state.docId = doc.id;
    editor.state.screen = "write";
    services.render();
    services.toast(message);
  }

  // Unfinished work on the case is reopened instead of starting another inspection.
  function resumeOpenWork(cid, importedRow) {
    const correction = draftDocFor(cid);
    if (correction && correction.correction) {
      openDraftDocument(correction, "Finish or discard the correction before starting another inspection");
      return true;
    }
    const unfinished = draftDocFor(cid);
    if (unfinished) {
      openDraftDocument(unfinished, "Continue the unfinished document first.");
      return true;
    }
    const open = draftReinspFor(cid) || services.unissuedVisitFor(cid);
    if (!open) return false;
    refreshImportedVisit(open, importedRow);
    editor.state.reinspId = open.id;
    editor.state.screen = "reinspect";
    services.restoreWalkFor(open);
    services.render();
    return true;
  }

  function sourceRefusal(src) {
    if (citationOnlyClosed(src)) return "This case closed with its initial citation; no follow-up inspection is required.";
    if (!src || !src.items.length) return "Finish and issue the notice first — a reinspection works off the document the owner received";
    if (src.type === "compliance" || src.items.every((i) => i.withdrawn))
      return "This case is completed. Use a new case for new observations or correct a recording error from the document history.";
    return "";
  }

  function startReinspection(cid, importedRow) {
    const refused = startRefusal(cid);
    if (refused) {
      services.toast(refused);
      return;
    }
    services.clearWalk();
    if (resumeOpenWork(cid, importedRow)) return;
    const src = services.sourceDocFor(cid);
    const unavailable = sourceRefusal(src);
    if (unavailable) {
      services.toast(unavailable);
      return;
    }
    const k = kase(cid);
    const r = {
      expectedHead: recordHead(cid),
      id: services.uid("r"),
      caseId: cid,
      sourceDocId: src.id,
      date: (importedRow && importedRow.date) || recordDay(services.today),
      time: (importedRow && importedRow.time) || "",
      draft: true,
      inspectorId: (importedRow && importedRow.inspectorId) || k.inspectorId,
      results: {},
      docId: null,
      ...(importedRow ? { importInspection: inspectionIdentity(importedRow) } : {}),
    };
    continuingItemsForVisits(src, reinspFor(src.caseId)).forEach((it) => {
      const carried = carriedResult(it);
      if (carried) Object.defineProperty(r.results, it.id, { value: carried, enumerable: true, writable: true, configurable: true });
    });
    editor.WORK.walk = null;
    workspace.REINSP.push(r);
    editor.state.reinspId = r.id;
    editor.state.screen = "reinspect";
    workspace.DIRTY = true;
    services.saveDrafts();
    services.render();
  }
  return { startReinspection };
}
