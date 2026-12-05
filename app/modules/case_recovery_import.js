// Import recovery: the import context, its private recovery copy and its restoration.
import { stableJSON, clone } from "./record_values.js";
import { workspaceState as workspace } from "./workspace_state.js";
import { editorState as editor } from "./editor_state.js";
import { recoverySelectionChanged, importOnlyWork } from "./case_recovery_checks.js";
import { recoveryProofGuard } from "./record_integrity.js";
import { recoveryState as recovery } from "./recovery_state.js";

// An import recovery restores only the import's own working fields onto an empty import form.
export function importRecoveryContext(selection, b) {
  return stableJSON([
    workspace.CASES,
    workspace.DOCS,
    workspace.REINSP,
    workspace.EVENTS,
    workspace.PENDING,
    workspace.SAVE_CHECKPOINTS,
    workspace.seq,
    editor.WORK,
    editor.RECORD_ATTEMPTS,
    [editor.state.screen, editor.state.modal, editor.state.docId, editor.state.reinspId, editor.state.acc],
    recoverySelectionChanged(selection, b),
  ]);
}

export async function persistImportRecovery(services, b, selection) {
  let cancelled = false;
  for (;;) {
    const before = importRecoveryContext(selection, b),
      proofGuard = recoveryProofGuard(services.recordIntegrity),
      staged = { ...services.draftBundle(), work: cancelled ? clone(editor.WORK) : importOnlyWork(editor.WORK, b.bundle.work) };
    if (!(await services.idbSet("drafts", staged)))
      throw new Error("Browser storage could not save the latest recovery work. Keep this tab open and download a workspace backup.");
    if (before !== importRecoveryContext(selection, b) || !proofGuard.unchanged()) {
      // A cancelled restore must remove its staged import from storage too. An unrelated edit is rebased instead.
      cancelled ||= recoverySelectionChanged(selection, b) || services.hasSetupWork();
      continue;
    }
    if (cancelled) return;
    editor.WORK = staged.work;
    editor.state.acc = editor.WORK.acc || null;
    editor.state.modal = null;
    editor.state.screen = "import";
    services.render();
    return;
  }
}

export async function restoreImportRecovery(services, b) {
  if (editor.WORK_PATCH) throw new Error("Another workspace change is saving");
  const previousPatch = editor.WORK_PATCH,
    selection = recovery.RECOVERY_SELECT_SEQ;
  let unlock;
  editor.WORK_PATCH = new Promise((resolve) => {
    unlock = resolve;
  });
  try {
    // Older autosaves finish first; newer autosaves capture only after this patch releases its barrier.
    await editor.LOCAL_SAVE_CHAIN;
    if (recoverySelectionChanged(selection, b)) return;
    if (services.hasSetupWork()) throw new Error("Import recovery needs an empty import form.");
    await persistImportRecovery(services, b, selection);
  } finally {
    editor.WORK_PATCH = previousPatch;
    unlock();
  }
}
