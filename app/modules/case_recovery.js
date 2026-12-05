import { workspaceState as workspace } from "./workspace_state.js";
import { editorState as editor } from "./editor_state.js";
import { recoveryState as recovery } from "./recovery_state.js";
import { clone } from "./record_values.js";
import { project } from "./case_records.js";
import { recoveryProofGuard } from "./record_integrity.js";
import { recoverySharedConflict, recoverySelectionChanged, requireCompatibleLocalHistory } from "./case_recovery_checks.js";
// Moved with the recovery checks; importers keep reading it from case recovery.
export { recoverySharedConflict } from "./case_recovery_checks.js";
import { importRecoveryContext, restoreImportRecovery } from "./case_recovery_import.js";
import {
  stageRecoveredCase,
  applyRecoveredCase,
  scopedListRecovery,
  caseRecoverySharedState,
  validateCaseRecovery,
  persistCaseRecovery,
  confirmRecoveryReplacement,
} from "./case_recovery_restore.js";

async function retainCurrentCaseWorkspace(services, selection, b) {
  for (;;) {
    const before = importRecoveryContext(selection, b),
      proofGuard = recoveryProofGuard(services.recordIntegrity);
    if (!(await persistCaseRecovery(services, clone(services.draftBundle()), clone(workspace.PENDING))))
      throw new Error("The latest work could not be saved. Keep this tab open and download a workspace backup.");
    if (before === importRecoveryContext(selection, b) && proofGuard.unchanged())
      throw new Error("Restore cancelled because the workspace changed. The newer work has been saved; select the backup again when ready.");
  }
}

async function restoreCaseRecovery(services, b, k, selection) {
  if (editor.WORK_PATCH) throw new Error("Another workspace change is saving");
  const previousPatch = editor.WORK_PATCH;
  let unlock;
  editor.WORK_PATCH = new Promise((resolve) => {
    unlock = resolve;
  });
  try {
    await editor.LOCAL_SAVE_CHAIN;
    if (recoverySelectionChanged(selection, b)) return;
    const current = workspace.CASES.find((c) => c.id === k.id || c.number === k.number);
    requireCompatibleLocalHistory(b, k, current);
    const local = current && services.caseUnsaved(current);
    if (current && !(await confirmRecoveryReplacement(services, b, k, local, selection))) return;
    // A pending save can confirm new history while the replacement safety copy is written.
    requireCompatibleLocalHistory(
      b,
      k,
      workspace.CASES.find((c) => c.id === k.id || c.number === k.number),
    );
    const staged = stageRecoveredCase(services, b, k);
    const pending = workspace.PENDING.filter((p) => p.cid !== k.id).concat(clone(b.pending));
    const before = importRecoveryContext(selection, b),
      proofGuard = recoveryProofGuard(services.recordIntegrity, b.bundle.integrityRecords);
    if (!(await persistCaseRecovery(services, staged, pending)))
      throw new Error("Browser storage could not commit the recovery; previous work was retained.");
    const stillCurrent = () => before === importRecoveryContext(selection, b) && proofGuard.unchanged();
    if (!stillCurrent()) await retainCurrentCaseWorkspace(services, selection, b);
    // Proof restoration is all-or-nothing and cannot supersede a newer shared verification.
    const restored = b.bundle.integrityRecords?.length ? await services.recordIntegrity.restore(b.bundle.integrityRecords, stillCurrent) : true;
    if (restored === false || before !== importRecoveryContext(selection, b) || !proofGuard.installed())
      await retainCurrentCaseWorkspace(services, selection, b);
    applyRecoveredCase(staged, pending);
    services.clearWalk();
    project();
    editor.state.modal = null;
    editor.state.screen = "cases";
    services.render();
    await services.refreshArtifactLocations();
    services.toast("Recovered " + k.number + " as unfinished work. No document was issued.");
  } finally {
    editor.WORK_PATCH = previousPatch;
    unlock();
  }
}

export function createCaseRecovery(services) {
  async function selectRecovery(row) {
    const token = ++recovery.RECOVERY_SELECT_SEQ;
    recovery.RECOVERY.loading = false;
    recovery.RECOVERY.selected = null;
    recovery.RECOVERY.selectedRow = null;
    recovery.RECOVERY.shared = null;
    services.render();
    const result = row.imported
      ? { backup: row.imported }
      : await services.helperJSON("/draft-backups/read", { workspace: row.workspace, case: row.case, name: row.name });
    if (editor.state.modal !== "recovery" || recovery.RECOVERY_SELECT_SEQ !== token) return;
    const backup = result.backup;
    validateCaseRecovery(services, backup, row);
    const shared = await caseRecoverySharedState(services, backup);
    if (editor.state.modal !== "recovery" || recovery.RECOVERY_SELECT_SEQ !== token) return;
    recovery.RECOVERY.selected = backup;
    recovery.RECOVERY.selectedRow = row;
    recovery.RECOVERY.shared = shared;
    services.render();
  }

  async function restoreRecovery() {
    const b = recovery.RECOVERY.selected;
    if (!b) return;
    const selection = recovery.RECOVERY_SELECT_SEQ;
    const row = recovery.RECOVERY.list.find((x) => x.workspace === b.workspace && x.case === b.case && x.number === b.number);
    if (!row) {
      services.toast("Select a backup again.");
      return;
    }
    try {
      validateCaseRecovery(services, b, row);
      const currentShared = await caseRecoverySharedState(services, b);
      if (recoverySelectionChanged(selection, b)) return;
      recovery.RECOVERY.shared = currentShared;
      if (recoverySharedConflict(currentShared))
        throw new Error("Review the changed shared record before restoring this draft. Export the backup first.");
      const k = b.bundle.cases[0];
      // Awaited inside the try, so a refusal still reaches the catch below.
      if (!k) return await restoreImportRecovery(services, b);
      await restoreCaseRecovery(services, b, k, selection);
    } catch (e) {
      services.toast("Recovery kept the current workspace: " + e.message);
    }
  }
  return {
    listRecovery: () => scopedListRecovery(services),
    selectRecovery,
    validateRecovery: (b, row) => validateCaseRecovery(services, b, row),
    restoreRecovery,
    ...(__TEST_BUILD__
      ? {
          recoverySharedState: (backup) => caseRecoverySharedState(services, backup),
          persistRecoveryState: (staged, pending) => persistCaseRecovery(services, staged, pending),
        }
      : {}),
  };
}
