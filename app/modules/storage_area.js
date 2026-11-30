/* Service area: Storage and recovery (moved from app_core.js, in its original order).
   Every cross-area dependency is declared once by app_core.js in `core`, grouped by the owning area; see SERVICE-AREAS.md. */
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
  const features = core.features;
  const wiring = core.wiring;

  const workspaceDatabase = createWorkspaceDatabase(deferredServices({ IDB_OK: () => IDB_OK, indexedDB: () => indexedDB }, ["IDB_OK", "indexedDB"]));
  const { idb, idbGet, idbSet } = workspaceDatabase;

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
  const { draftBundle, saveDrafts, restoreDrafts } = draftPersistence;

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
  const { helperFolder, writeToFolder, writeIndexFile } = sharedCaseStorage;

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
  const { queuePending, restorePending, flushPending } = pendingCaseSaves;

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
  const { saveCaseFile } = caseSaveWorkflow;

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
  const { loadCaseFile, mergeSharedFile } = caseLoading;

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
  const { downloadWorkspace, restoreWorkspaceBackup } = workspaceBackup;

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
  const { recoveryWorkspace, recoveryCaseKey, recoverySnapshot, recoveryJobs, backupUnfinished, scheduleRecoveryBackup } = automaticRecovery;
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
  const { listRecovery, selectRecovery, validateRecovery, restoreRecovery } = caseRecovery;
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
  const { unissuedVisitFor, worksheetFaults, returnToWorksheet, restorePreviousDraft, discardWorksheet } = worksheetWorkflow;

  return {
    idb,
    idbGet,
    idbSet,
    draftBundle,
    saveDrafts,
    restoreDrafts,
    helperFolder,
    writeToFolder,
    writeIndexFile,
    queuePending,
    restorePending,
    flushPending,
    saveCaseFile,
    loadCaseFile,
    mergeSharedFile,
    downloadWorkspace,
    restoreWorkspaceBackup,
    recoveryWorkspace,
    recoveryCaseKey,
    recoverySnapshot,
    recoveryJobs,
    backupUnfinished,
    scheduleRecoveryBackup,
    listRecovery,
    selectRecovery,
    validateRecovery,
    restoreRecovery,
    unissuedVisitFor,
    worksheetFaults,
    returnToWorksheet,
    restorePreviousDraft,
    discardWorksheet,
    recoveryIncluded,
    recoverySharedState,
    persistRecoveryState,
  };
}
