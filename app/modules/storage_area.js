/* Service area: Storage and recovery (moved from app_core.js, in its original order); see SERVICE-AREAS.md.
   Every cross-area dependency is declared once by app_core.js in `core`, grouped by the owning area. The area's own
   exported functions also arrive through `core`, so each call resolves app_core's exported binding as before. */
import { createWorkspaceDatabase } from "./workspace_database.js";
import { deferredServices } from "./deferred_services.js";
import { IDB_OK, CASEDIR_EXPECT, COMMITTED } from "./app_base.js";
import { createDraftPersistence } from "./draft_persistence.js";
import { project, mergeCaseEvents, caseFile, rememberSaved, caseNumberAllowed } from "./case_records.js";
import { createSharedCaseStorage } from "./shared_case_storage.js";
import { createPendingCaseSaves } from "./pending_case_saves.js";
import { createCaseSaveWorkflow } from "./case_save_workflow.js";
import { createCaseLoading } from "./case_loading.js";
import { createWorkspaceBackup } from "./workspace_backup.js";
import { hasSetupWork } from "./working_papers.js";
import { createAutomaticRecovery } from "./automatic_recovery.js";
import { rnd12 } from "./record_ids.js";
import { createCaseRecovery } from "./case_recovery.js";
import { createWorksheetWorkflow } from "./worksheet_workflow.js";
import { sourceDocFor } from "./writer_queries.js";

export function createStorageArea(core) {
  const { captureWork, toast, renderRecoveryStatus } = core.documents;
  const {
    updateSaveStatus,
    writeSummary,
    downloadFile,
    grantCaseFolder,
    refreshArtifactLocations,
    compareSharedCase,
    walkIdentity,
    caseUnsaved,
    clearWalk,
    dueCheck,
  } = core.caseWork;
  const { render, helperJSON } = core.screens;
  const {
    idb,
    idbGet,
    idbSet,
    scheduleRecoveryBackup,
    draftBundle,
    saveDrafts,
    writeToFolder,
    loadCaseFile,
    mergeSharedFile,
    queuePending,
    downloadWorkspace,
    recoveryCaseKey,
    recoverySnapshot,
  } = core.storage;
  const features = core.features;
  const wiring = core.wiring;

  const workspaceDatabase = createWorkspaceDatabase(deferredServices({ IDB_OK: () => IDB_OK, indexedDB: () => indexedDB }, ["IDB_OK", "indexedDB"]));

  const draftPersistence = createDraftPersistence(
    deferredServices(
      {
        recordIntegrity: () => features.recordIntegrity,
        captureWork: () => captureWork,
        updateSaveStatus: () => updateSaveStatus,
        scheduleRecoveryBackup: () => scheduleRecoveryBackup,
        IDB_OK: () => IDB_OK,
        idbGet: () => idbGet,
        idbSet: () => idbSet,
        project: () => project,
        render: () => render,
        toast: () => toast,
      },
      ["recordIntegrity", "IDB_OK"],
    ),
  );

  const sharedCaseStorage = createSharedCaseStorage(
    deferredServices(
      {
        CASEDIR_EXPECT: () => CASEDIR_EXPECT,
        helperJSON: () => helperJSON,
        recordIntegrity: () => features.recordIntegrity,
        COMMITTED: () => COMMITTED,
        mergeCaseEvents: () => mergeCaseEvents,
        project: () => project,
      },
      ["CASEDIR_EXPECT", "recordIntegrity", "COMMITTED"],
    ),
  );

  const pendingCaseSaves = createPendingCaseSaves(
    deferredServices(
      {
        idbSet: () => idbSet,
        toast: () => toast,
        idbGet: () => idbGet,
        IDB_OK: () => IDB_OK,
        render: () => render,
        loadCaseFile: () => loadCaseFile,
        mergeSharedFile: () => mergeSharedFile,
        caseFile: () => caseFile,
        writeToFolder: () => writeToFolder,
        rememberSaved: () => rememberSaved,
        writeSummary: () => writeSummary,
        saveDrafts: () => saveDrafts,
      },
      ["IDB_OK"],
    ),
  );

  const caseSaveWorkflow = createCaseSaveWorkflow(
    deferredServices({
      caseNumberAllowed: () => caseNumberAllowed,
      caseFile: () => caseFile,
      downloadWorkspace: () => downloadWorkspace,
      rememberSaved: () => rememberSaved,
      downloadFile: () => downloadFile,
      toast: () => toast,
      render: () => render,
      grantCaseFolder: () => grantCaseFolder,
      mergeSharedFile: () => mergeSharedFile,
      queuePending: () => queuePending,
      writeToFolder: () => writeToFolder,
      idbSet: () => idbSet,
      writeSummary: () => writeSummary,
      saveDrafts: () => saveDrafts,
    }),
  );

  const caseLoading = createCaseLoading(
    deferredServices(
      {
        toast: () => toast,
        recordIntegrity: () => features.recordIntegrity,
        render: () => render,
        saveDrafts: () => saveDrafts,
        refreshArtifactLocations: () => refreshArtifactLocations,
      },
      ["recordIntegrity"],
    ),
  );

  const workspaceBackup = createWorkspaceBackup(
    deferredServices(
      {
        captureWork: () => captureWork,
        draftBundle: () => draftBundle,
        downloadFile: () => downloadFile,
        toast: () => toast,
        hasSetupWork: () => hasSetupWork,
        idbSet: () => idbSet,
        recordIntegrity: () => features.recordIntegrity,
        render: () => render,
        saveDrafts: () => saveDrafts,
        refreshArtifactLocations: () => refreshArtifactLocations,
        today: () => today,
      },
      ["recordIntegrity", "today"],
    ),
  );

  const automaticRecovery = createAutomaticRecovery(
    deferredServices(
      {
        localStorage: () => localStorage,
        RECOVERY_WORKSPACE_KEY: () => wiring.RECOVERY_WORKSPACE_KEY,
        RECOVERY_CASE_KEYS: () => wiring.RECOVERY_CASE_KEYS,
        RECOVERY_WORKSPACE: () => wiring.RECOVERY_WORKSPACE,
        rnd12: () => rnd12,
        draftBundle: () => draftBundle,
        helperJSON: () => helperJSON,
        renderRecoveryStatus: () => renderRecoveryStatus,
        setTimeout: () => setTimeout,
        clearTimeout: () => clearTimeout,
      },
      ["localStorage", "RECOVERY_WORKSPACE_KEY", "RECOVERY_CASE_KEYS", "RECOVERY_WORKSPACE"],
    ),
  );

  const { recoveryIncluded } = automaticRecovery;

  const caseRecovery = createCaseRecovery(
    deferredServices(
      {
        recordIntegrity: () => features.recordIntegrity,
        render: () => render,
        helperJSON: () => helperJSON,
        compareSharedCase: () => compareSharedCase,
        walkIdentity: () => walkIdentity,
        IDB_OK: () => IDB_OK,
        idb: () => idb,
        idbGet: () => idbGet,
        idbSet: () => idbSet,
        draftBundle: () => draftBundle,
        toast: () => toast,
        hasSetupWork: () => hasSetupWork,
        caseUnsaved: () => caseUnsaved,
        recoverySnapshot: () => recoverySnapshot,
        recoveryCaseKey: () => recoveryCaseKey,
        RECOVERY_WORKSPACE: () => wiring.RECOVERY_WORKSPACE,
        confirm: () => confirm,
        clearWalk: () => clearWalk,
        refreshArtifactLocations: () => refreshArtifactLocations,
      },
      ["recordIntegrity", "IDB_OK", "RECOVERY_WORKSPACE"],
    ),
  );

  const { recoverySharedState, persistRecoveryState } = caseRecovery;

  const worksheetWorkflow = createWorksheetWorkflow(
    deferredServices(
      {
        sourceDocFor: () => sourceDocFor,
        today: () => today,
        dueCheck: () => dueCheck,
        saveDrafts: () => saveDrafts,
        render: () => render,
        toast: () => toast,
        clearWalk: () => clearWalk,
      },
      ["today"],
    ),
  );

  return {
    idb: workspaceDatabase.idb,
    idbGet: workspaceDatabase.idbGet,
    idbSet: workspaceDatabase.idbSet,
    draftBundle: draftPersistence.draftBundle,
    saveDrafts: draftPersistence.saveDrafts,
    restoreDrafts: draftPersistence.restoreDrafts,
    helperFolder: sharedCaseStorage.helperFolder,
    writeToFolder: sharedCaseStorage.writeToFolder,
    writeIndexFile: sharedCaseStorage.writeIndexFile,
    queuePending: pendingCaseSaves.queuePending,
    restorePending: pendingCaseSaves.restorePending,
    flushPending: pendingCaseSaves.flushPending,
    saveCaseFile: caseSaveWorkflow.saveCaseFile,
    loadCaseFile: caseLoading.loadCaseFile,
    mergeSharedFile: caseLoading.mergeSharedFile,
    downloadWorkspace: workspaceBackup.downloadWorkspace,
    restoreWorkspaceBackup: workspaceBackup.restoreWorkspaceBackup,
    recoveryWorkspace: automaticRecovery.recoveryWorkspace,
    recoveryCaseKey: automaticRecovery.recoveryCaseKey,
    recoverySnapshot: automaticRecovery.recoverySnapshot,
    recoveryJobs: automaticRecovery.recoveryJobs,
    backupUnfinished: automaticRecovery.backupUnfinished,
    scheduleRecoveryBackup: automaticRecovery.scheduleRecoveryBackup,
    listRecovery: caseRecovery.listRecovery,
    selectRecovery: caseRecovery.selectRecovery,
    validateRecovery: caseRecovery.validateRecovery,
    restoreRecovery: caseRecovery.restoreRecovery,
    unissuedVisitFor: worksheetWorkflow.unissuedVisitFor,
    worksheetFaults: worksheetWorkflow.worksheetFaults,
    returnToWorksheet: worksheetWorkflow.returnToWorksheet,
    restorePreviousDraft: worksheetWorkflow.restorePreviousDraft,
    discardWorksheet: worksheetWorkflow.discardWorksheet,
    caseLoading,
    recoveryIncluded,
    recoverySharedState,
    persistRecoveryState,
  };
}
