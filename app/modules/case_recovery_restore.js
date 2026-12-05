// Case recovery: staging, validating, persisting and confirming a recovered case.
import { clone } from "./record_values.js";
import { workspaceState as workspace } from "./workspace_state.js";
import { editorState as editor } from "./editor_state.js";
import { doc } from "./writer_queries.js";
import { recoveryState as recovery } from "./recovery_state.js";
import { caseFileFault } from "./case_file_rules.js";
import {
  requireRecoveryShape,
  requireRelatedRecoveryWork,
  requireRecoveryReferences,
  recoveryWorkMatches,
  recoverySelectionChanged,
  requireCompatibleLocalHistory,
} from "./case_recovery_checks.js";
import { SCHEMA } from "./document_types.js";
import { importRecoveryContext } from "./case_recovery_import.js";

export function stageRecoveredCase(services, b, k) {
  const current = services.draftBundle(),
    records = b.bundle.integrityRecords || [];
  return {
    ...current,
    ...(records.length
      ? { integrityRecords: (current.integrityRecords || []).filter((f) => f.case?.number !== k.number).concat(clone(records)) }
      : {}),
    cases: workspace.CASES.filter((c) => c.id !== k.id).concat([clone(k)]),
    docs: workspace.DOCS.filter((d) => d.draft && d.caseId !== k.id).concat(clone(b.bundle.docs)),
    reinsp: workspace.REINSP.filter((r) => r.draft && r.caseId !== k.id).concat(clone(b.bundle.reinsp)),
    events: { ...workspace.EVENTS, [k.id]: clone(b.bundle.events[k.id] || []) },
    recordAttempts: {
      ...Object.fromEntries(Object.entries(editor.RECORD_ATTEMPTS).filter(([, x]) => x.cid !== k.id)),
      ...clone(b.bundle.recordAttempts || {}),
    },
    checkpoints: { ...workspace.SAVE_CHECKPOINTS, [k.id]: clone(b.bundle.checkpoints?.[k.id] || null) },
    seq: Math.max(workspace.seq, b.bundle.seq || 0),
    work: {
      ...clone(editor.WORK),
      walk: b.bundle.work.walk ? clone(b.bundle.work.walk) : editor.WORK.walk?.context?.startsWith(k.id + "|") ? null : editor.WORK.walk,
      recordForms: {
        ...Object.fromEntries(Object.entries(editor.WORK.recordForms || {}).filter(([id]) => doc(id.split(":")[0])?.caseId !== k.id)),
        ...clone(b.bundle.work.recordForms),
      },
    },
  };
}

export function applyRecoveredCase(staged, pending) {
  workspace.CASES = staged.cases;
  workspace.DOCS = staged.docs;
  workspace.REINSP = staged.reinsp;
  workspace.EVENTS = staged.events;
  editor.RECORD_ATTEMPTS = staged.recordAttempts;
  workspace.SAVE_CHECKPOINTS = staged.checkpoints;
  workspace.PENDING = pending;
  editor.WORK = staged.work;
  workspace.seq = staged.seq;
}

export async function scopedListRecovery(services) {
  const token = ++recovery.RECOVERY_SELECT_SEQ;
  recovery.RECOVERY.loading = true;
  recovery.RECOVERY.selected = null;
  recovery.RECOVERY.selectedRow = null;
  recovery.RECOVERY.shared = null;
  editor.state.modal = "recovery";
  services.render();
  try {
    const result = await services.helperJSON("/draft-backups/list");
    if (editor.state.modal !== "recovery" || recovery.RECOVERY_SELECT_SEQ !== token) return;
    recovery.RECOVERY.list = result.backups;
    recovery.RECOVERY.error = "";
  } catch (e) {
    if (editor.state.modal !== "recovery" || recovery.RECOVERY_SELECT_SEQ !== token) return;
    recovery.RECOVERY.error = e.message;
    recovery.RECOVERY.list = [];
  }
  recovery.RECOVERY.loading = false;
  services.render();
}

// Individual-case recovery coordination; UI, helper/shared comparison and device storage stay supplied.
// The shared record's state for a backup, compared with the backed-up history.
export async function caseRecoverySharedState(services, backup) {
  const k = backup.bundle.cases[0];
  if (!k) return "Import recovery has no shared case record.";
  try {
    const opened = await services.helperJSON("/cases/resolve?number=" + encodeURIComponent(k.number));
    const sf = opened.file,
      fault = caseFileFault(sf);
    if (fault) return { kind: "invalid", detail: "Shared record unreadable: " + fault };
    return services.compareSharedCase(k, backup.bundle.events[k.id] || [], sf, backup.bundle.checkpoints?.[k.id], true);
  } catch (e) {
    return {
      kind: e.name === "NotFoundError" ? "missing" : e.definitive ? "invalid" : "unavailable",
      detail:
        e.name === "NotFoundError" ? "No shared case record exists yet." : "Shared record unavailable; publication will recheck it. " + e.message,
    };
  }
}

// A backup is restorable only when its shape, history, related work and references are consistent.
export function validateCaseRecovery(services, b, row) {
  requireRecoveryShape(b, row);
  const k = b.bundle.cases[0],
    cid = k?.id;
  if (k) {
    if (
      k.number !== b.number ||
      caseFileFault({ format: "madison-case-file", schema: SCHEMA, case: k, inspectors: [], events: b.bundle.events[cid] || [] })
    )
      throw new Error("Invalid backed-up case history");
  }
  requireRelatedRecoveryWork(b, k, cid);
  requireRecoveryReferences(services, b, k, cid);
  return true;
}

// Commit the recovered drafts and pending saves together, rolling back browser storage if the second write fails.
export async function persistCaseRecovery(services, staged, pending) {
  if (services.IDB_OK) {
    try {
      const db = await services.idb();
      return await new Promise((resolve) => {
        const tx = db.transaction("kv", "readwrite"),
          store = tx.objectStore("kv");
        store.put(pending, "pending");
        store.put(staged, "drafts");
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      });
    } catch {
      return false;
    }
  }
  // The synthetic harness has no IndexedDB and exercises failure/rollback with services.idbSet.
  const oldPending = await services.idbGet("pending"),
    oldDrafts = await services.idbGet("drafts");
  if (!(await services.idbSet("pending", pending))) return false;
  if (await services.idbSet("drafts", staged)) return true;
  if (!(await services.idbSet("pending", oldPending || [])) || !(await services.idbSet("drafts", oldDrafts || services.draftBundle())))
    throw new Error("Browser storage rollback failed. Keep this tab open and export the workspace.");
  return false;
}

// Different local work is first saved as a recovery copy, then replaced only after confirmation. False stops the restore.
export async function confirmRecoveryReplacement(services, b, k, local, selection) {
  const same = recoveryWorkMatches(b, k);
  if (!same) {
    const copy = services.recoverySnapshot(k.id, services.recoveryCaseKey(k.id));
    const before = importRecoveryContext(selection, b);
    copy.preReplacement = true;
    await services.helperJSON("/draft-backups/write", { workspace: services.RECOVERY_WORKSPACE, case: copy.case, backup: copy });
    if (recoverySelectionChanged(selection, b)) return false;
    requireCompatibleLocalHistory(
      b,
      k,
      workspace.CASES.find((c) => c.id === k.id || c.number === k.number),
    );
    if (before !== importRecoveryContext(selection, b))
      throw new Error("Local work changed while its safety copy was saving. Select the backup again.");
    if (
      !services.confirm(
        "Local work differs (" +
          (local || "existing case") +
          "). A recovery copy was saved first. Replace this case with the selected backup from " +
          b.at +
          "?",
      )
    )
      return false;
  }
  return true;
}
