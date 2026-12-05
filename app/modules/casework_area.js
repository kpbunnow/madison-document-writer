/* Service area: Case work (moved from app_core.js, in its original order); see SERVICE-AREAS.md.
   Every cross-area dependency is declared once by app_core.js in `core`, grouped by the owning area. The area's own
   exported functions also arrive through `core`, so each call resolves app_core's exported binding as before. */
import { createFolderConnections } from "./folder_connections.js";
import { deferredServices } from "./deferred_services.js";
import { FS_OK, CASEDIR_EXPECT, IDB_OK, uid, MINDUE, COMMITTED } from "./app_base.js";
import { createCaseFolderWorkflow } from "./case_folder_workflow.js";
import { createLocalCaseFiles } from "./local_case_files.js";
import { createDraftSaveControls } from "./draft_save_controls.js";
import { createCaseWorkspaceActions } from "./case_workspace_actions.js";
import { createReinspectionEntry } from "./reinspection_entry.js";
import { sourceDocFor } from "./writer_queries.js";
import { createRecipientWorkflow } from "./recipient_workflow.js";
import { createReinspection } from "./reinspection.js";
import { fmtDate, fmtTime } from "./presentation_format.js";
import { inspAt } from "./inspection_facts.js";
import { parseTime, validISO } from "./calendar.js";
import { itemHistory, itemInspectionHistory } from "./inspection_history.js";
import { dueContext, dueDateSpacingConflicts, createDeadlineAssignment } from "./deadline_assignment.js";
import { createLanguageCatalog } from "./language_catalog.js";
import { allItems } from "./catalog_queries.js";
import { project, rememberSaved } from "./case_records.js";
import { catalogKey } from "./catalog_forms.js";
import { WORKFLOW_PREFS_KEY } from "./workflow_preferences.js";
import { createAccelaImport } from "./accela_import.js";
import { createCaseActivity } from "./case_activity.js";
import { createPdfArtifacts } from "./pdf_artifacts.js";
import { createWriterHandoff } from "./writer_handoff.js";
import { createItemSelection } from "./item_selection.js";
import { createCitationWorkflow } from "./citation_workflow.js";
import { chargeChoices, choosesCharge, feeLines } from "./citation_charges.js";
import { createWorkspaceTasks } from "./workspace_tasks.js";
import { hasSetupWork } from "./working_papers.js";
import { unchangedCorrectionValue } from "./correction_comparison.js";

export function createCaseWorkArea(core) {
  const {
    idbSet,
    flushPending,
    helperFolder,
    idbGet,
    writeIndexFile,
    loadCaseFile,
    saveDrafts,
    unissuedVisitFor,
    worksheetFaults,
    returnToWorksheet,
    draftBundle,
    saveCaseFile,
    recoveryCaseKey,
    recoverySnapshot,
    scheduleRecoveryBackup,
  } = core.storage;
  const { toast, app_savedworkContext, checks, captureWork, applyDeposit, citationNumber, nextCourtDate, changeChargeBasis } = core.documents;
  const { render, summarize, shell, renderKeep, screenCases, helperJSON, caseState, focusIssuedCase } = core.screens;
  const { refreshSheet, newDoc } = core.features;
  const { isLocked, structEditable, citationPricingDate, initialOrderCitation } = core.wiring;
  const {
    grantCaseFolder,
    listCaseFolder,
    scheduleDraftSave,
    clearWalk,
    caseUnsaved,
    restoreWalkFor,
    startReinspection,
    validateAndStandardizeAddresses,
    duePanel,
    preflightCase,
    depositComplete,
  } = core.caseWork;
  const features = core.features;
  const wiring = core.wiring;

  const folderConnections = createFolderConnections(
    deferredServices(
      {
        FS_OK: () => FS_OK,
        window: () => window,
        idbSet: () => idbSet,
        flushPending: () => flushPending,
        toast: () => toast,
        render: () => render,
        helperFolder: () => helperFolder,
        CASEDIR_EXPECT: () => CASEDIR_EXPECT,
        idbGet: () => idbGet,
      },
      ["FS_OK", "window", "CASEDIR_EXPECT"],
    ),
  );

  const caseFolderWorkflow = createCaseFolderWorkflow(
    deferredServices(
      {
        toast: () => toast,
        grantCaseFolder: () => grantCaseFolder,
        summarize: () => summarize,
        writeIndexFile: () => writeIndexFile,
        render: () => render,
        recordIntegrity: () => features.recordIntegrity,
        loadCaseFile: () => loadCaseFile,
      },
      ["recordIntegrity"],
    ),
  );

  const localCaseFiles = createLocalCaseFiles(
    deferredServices(
      {
        Blob: () => Blob,
        URL: () => URL,
        document: () => document,
        setTimeout: () => setTimeout,
        FileReader: () => FileReader,
        toast: () => toast,
        loadCaseFile: () => loadCaseFile,
      },
      ["Blob", "URL", "document", "FileReader"],
    ),
  );

  const draftSaveControls = createDraftSaveControls(
    deferredServices(
      {
        document: () => document,
        app_savedworkContext: () => app_savedworkContext,
        IDB_OK: () => IDB_OK,
        setTimeout: () => setTimeout,
        clearTimeout: () => clearTimeout,
        saveDrafts: () => saveDrafts,
      },
      ["document", "IDB_OK"],
    ),
  );

  const caseWorkspaceActions = createCaseWorkspaceActions(
    deferredServices({ toast: () => toast, clearWalk: () => clearWalk, saveDrafts: () => saveDrafts, render: () => render }),
  );

  const reinspectionEntry = createReinspectionEntry(
    deferredServices(
      {
        snow: () => features.snow,
        recordIntegrity: () => features.recordIntegrity,
        clearWalk: () => clearWalk,
        restoreWalkFor: () => restoreWalkFor,
        uid: () => uid,
        saveDrafts: () => saveDrafts,
        render: () => render,
        sourceDocFor: () => sourceDocFor,
        unissuedVisitFor: () => unissuedVisitFor,
        today: () => today,
        toast: () => toast,
      },
      ["snow", "recordIntegrity", "today"],
    ),
  );

  const recipientWorkflow = createRecipientWorkflow(
    deferredServices({ addressParser: () => features.addressParser, render: () => render }, ["addressParser"]),
  );

  const reinspection = createReinspection({
    ui: deferredServices({
      toast: () => toast,
      shell: () => shell,
      renderKeep: () => renderKeep,
      screenCases: () => screenCases,
      render: () => render,
    }),
    inspection: deferredServices({
      fmtDate: () => fmtDate,
      inspAt: () => inspAt,
      parseTime: () => parseTime,
      validISO: () => validISO,
      checks: () => checks,
      captureWork: () => captureWork,
      itemHistory: () => itemHistory,
      itemInspectionHistory: () => itemInspectionHistory,
      worksheetFaults: () => worksheetFaults,
      returnToWorksheet: () => returnToWorksheet,
      dueContext: () => dueContext,
      dueDateSpacingConflicts: () => dueDateSpacingConflicts,
      duePanel: () => duePanel,
      isLocked: () => isLocked,
      uid: () => uid,
      openImportWorkspace: () => openImportWorkspace,
    }),
    authoring: deferredServices(
      {
        applyDeposit: () => applyDeposit,
        citationNumber: () => citationNumber,
        nextCourtDate: () => nextCourtDate,
        scheduleDraftSave: () => scheduleDraftSave,
        validateAndStandardizeAddresses: () => validateAndStandardizeAddresses,
        saveDrafts: () => saveDrafts,
        newDocuments: () => features.newDocuments,
        MINDUE: () => MINDUE,
        depositStep: () => features.depositStep,
      },
      ["newDocuments", "depositStep"],
    ),
  });

  const { worksheetCheckPanel } = reinspection;

  const languageCatalog = createLanguageCatalog(
    deferredServices(
      {
        allItems: () => allItems,
        toast: () => toast,
        helperJSON: () => helperJSON,
        idbSet: () => idbSet,
        loadCaseFile: () => loadCaseFile,
        project: () => project,
        rememberSaved: () => rememberSaved,
        caseUnsaved: () => caseUnsaved,
        draftBundle: () => draftBundle,
        saveCaseFile: () => saveCaseFile,
        saveDrafts: () => saveDrafts,
        clearWalk: () => clearWalk,
        captureWork: () => captureWork,
        catalogKey: () => catalogKey,
        recoveryCaseKey: () => recoveryCaseKey,
        recoverySnapshot: () => recoverySnapshot,
        scheduleRecoveryBackup: () => scheduleRecoveryBackup,
        render: () => render,
        A11Y: () => wiring.A11Y,
        RECOVERY_WORKSPACE: () => wiring.RECOVERY_WORKSPACE,
        WORKFLOW_PREFS_KEY: () => WORKFLOW_PREFS_KEY,
        navigation: () => features.navigation,
        recordIntegrity: () => features.recordIntegrity,
        app_savedworkContext: () => app_savedworkContext,
        refreshSheet: () => refreshSheet,
      },
      ["A11Y", "RECOVERY_WORKSPACE", "WORKFLOW_PREFS_KEY", "navigation", "recordIntegrity"],
    ),
  );

  const { resolvedCaseFields } = languageCatalog;

  const accelaImport = createAccelaImport(
    deferredServices(
      {
        fmtTime: () => fmtTime,
        toast: () => toast,
        fmtDate: () => fmtDate,
        snow: () => features.snow,
        uid: () => uid,
        citationPricing: () => features.citationPricing,
        COMMITTED: () => COMMITTED,
        newDoc: () => newDoc,
        sourceDocFor: () => sourceDocFor,
        loadCaseFile: () => loadCaseFile,
        helperJSON: () => helperJSON,
        shell: () => shell,
        unissuedVisitFor: () => unissuedVisitFor,
        caseState: () => caseState,
        render: () => render,
        scheduleDraftSave: () => scheduleDraftSave,
        listCaseFolder: () => listCaseFolder,
        saveDrafts: () => saveDrafts,
        startReinspection: () => startReinspection,
        captureWork: () => captureWork,
        preflightCase: () => preflightCase,
      },
      ["snow", "citationPricing", "COMMITTED"],
    ),
  );
  const {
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
  } = accelaImport;
  const { accHM, accSerial, accWhen, accParcel, applyImportRule, accelaPanel, sqlReport, lookupPlanSignature, lookupCanOpen } = accelaImport;

  const caseActivity = createCaseActivity(
    deferredServices(
      {
        caseState: () => caseState,
        sourceDocFor: () => sourceDocFor,
        fmtDate: () => fmtDate,
        navigation: () => features.navigation,
        A11Y: () => wiring.A11Y,
        today: () => today,
      },
      ["navigation", "A11Y", "today"],
    ),
  );

  const { remindersDue } = caseActivity;

  const pdfArtifacts = createPdfArtifacts(
    deferredServices(
      { navigation: () => features.navigation, A11Y: () => wiring.A11Y, helperJSON: () => helperJSON, toast: () => toast, render: () => render },
      ["navigation", "A11Y"],
    ),
  );

  const writerHandoff = createWriterHandoff(
    deferredServices(
      {
        render: () => render,
        preflightCase: () => preflightCase,
        helperJSON: () => helperJSON,
        loadCaseFile: () => loadCaseFile,
        focusIssuedCase: () => focusIssuedCase,
        WRITER_READY_WAIT: () => wiring.WRITER_READY_WAIT,
        HANDOFF_CHANNEL: () => wiring.HANDOFF_CHANNEL,
      },
      ["WRITER_READY_WAIT", "HANDOFF_CHANNEL"],
    ),
  );

  const deadlineAssignment = createDeadlineAssignment(
    deferredServices(
      {
        MINDUE: () => MINDUE,
        structEditable: () => structEditable,
        isLocked: () => isLocked,
        fmtDate: () => fmtDate,
        navigation: () => features.navigation,
        A11Y: () => wiring.A11Y,
        snow: () => features.snow,
      },
      ["navigation", "A11Y", "snow"],
    ),
  );

  const itemSelection = createItemSelection(deferredServices({ uid: () => uid, snow: () => features.snow }, ["snow"]));

  const citationWorkflow = createCitationWorkflow(
    deferredServices(
      {
        administration: () => features.administration,
        citationPricing: () => features.citationPricing,
        citationPricingDate: () => citationPricingDate,
        depositStep: () => features.depositStep,
        initialCitations: () => features.initialCitations,
        initialOrderCitation: () => initialOrderCitation,
        isLocked: () => isLocked,
        snow: () => features.snow,
        unchangedCorrectionValue: () => unchangedCorrectionValue,
        applyDeposit: () => applyDeposit,
        changeCharge: () => changeChargeBasis,
        chargeChoices: () => chargeChoices,
        choosesCharge: () => choosesCharge,
        feeLines: () => feeLines,
        fmtDate: () => fmtDate,
        today: () => today,
      },
      ["administration", "citationPricing", "depositStep", "initialCitations", "snow", "today"],
    ),
  );

  const workspaceTaskPresentation = createWorkspaceTasks(
    deferredServices({ fmtDate: () => fmtDate, hasSetupWork: () => hasSetupWork, depositComplete: () => depositComplete }),
  );

  return {
    linkCaseFolder: folderConnections.linkCaseFolder,
    restoreCaseFolder: folderConnections.restoreCaseFolder,
    grantCaseFolder: folderConnections.grantCaseFolder,
    writeSummary: caseFolderWorkflow.writeSummary,
    rebuildIndex: caseFolderWorkflow.rebuildIndex,
    listCaseFolder: caseFolderWorkflow.listCaseFolder,
    openFromFolder: caseFolderWorkflow.openFromFolder,
    downloadFile: localCaseFiles.downloadFile,
    pickCaseFile: localCaseFiles.pickCaseFile,
    updateSaveStatus: draftSaveControls.updateSaveStatus,
    scheduleDraftSave: draftSaveControls.scheduleDraftSave,
    discardDraft: caseWorkspaceActions.discardDraft,
    caseUnsaved: caseWorkspaceActions.caseUnsaved,
    removeCase: caseWorkspaceActions.removeCase,
    clearCases: caseWorkspaceActions.clearCases,
    startReinspection: reinspectionEntry.startReinspection,
    validateAndStandardizeAddresses: recipientWorkflow.validateAndStandardizeAddresses,
    recipientPreview: recipientWorkflow.recipientPreview,
    addCC: recipientWorkflow.addCC,
    removeCC: recipientWorkflow.removeCC,
    addEmail: recipientWorkflow.addEmail,
    removeEmail: recipientWorkflow.removeEmail,
    walkIdentity: reinspection.walkIdentity,
    clearWalk: reinspection.clearWalk,
    restoreWalkFor: reinspection.restoreWalkFor,
    ensureWalkContext: reinspection.ensureWalkContext,
    nextWalkItem: reinspection.nextWalkItem,
    focusWalkItem: reinspection.focusWalkItem,
    walkItemReady: reinspection.walkItemReady,
    advanceWalk: reinspection.advanceWalk,
    skipWalkDetails: reinspection.skipWalkDetails,
    returnWalkDetails: reinspection.returnWalkDetails,
    previousWalk: reinspection.previousWalk,
    editableWalkItem: reinspection.editableWalkItem,
    recordReinspectionOutcome: reinspection.recordReinspectionOutcome,
    undoWalkOutcome: reinspection.undoWalkOutcome,
    narrativeFor: reinspection.narrativeFor,
    attachCheckTargets: reinspection.attachCheckTargets,
    worksheetChecks: reinspection.worksheetChecks,
    highlightOpenChecks: reinspection.highlightOpenChecks,
    focusCheckTarget: reinspection.focusCheckTarget,
    dueCheck: reinspection.dueCheck,
    checkRowHTML: reinspection.checkRowHTML,
    screenReinspect: reinspection.screenReinspect,
    docFromReinspection: reinspection.docFromReinspection,
    catalogReview: languageCatalog.catalogReview,
    catalogStatus: languageCatalog.catalogStatus,
    effectiveCatalog: languageCatalog.effectiveCatalog,
    catalogItem: languageCatalog.catalogItem,
    catalogDraftBlocked: languageCatalog.catalogDraftBlocked,
    catalogDraftNotice: languageCatalog.catalogDraftNotice,
    adoptCatalogReview: languageCatalog.adoptCatalogReview,
    catalogSelection: languageCatalog.catalogSelection,
    catalogVisible: languageCatalog.catalogVisible,
    refreshCatalog: languageCatalog.refreshCatalog,
    catalogForm: languageCatalog.catalogForm,
    catalogReplacementOptions: languageCatalog.catalogReplacementOptions,
    catalogReviewPanel: languageCatalog.catalogReviewPanel,
    compareSharedCase: languageCatalog.compareSharedCase,
    preflightCase: languageCatalog.preflightCase,
    sharedChangeModal: languageCatalog.sharedChangeModal,
    keepChangedLocal: languageCatalog.keepChangedLocal,
    openChangedShared: languageCatalog.openChangedShared,
    persistWorkspacePatch: languageCatalog.persistWorkspacePatch,
    applyConflict: languageCatalog.applyConflict,
    safetyCaseStatus: languageCatalog.safetyCaseStatus,
    showSafety: languageCatalog.showSafety,
    showHealth: languageCatalog.showHealth,
    inspectLock: languageCatalog.inspectLock,
    showLock: languageCatalog.showLock,
    saveWorkflowPrefs: languageCatalog.saveWorkflowPrefs,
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
    remindersPanel: caseActivity.remindersPanel,
    showReminders: caseActivity.showReminders,
    showReminderDraft: caseActivity.showReminderDraft,
    timelineRows: caseActivity.timelineRows,
    showTimeline: caseActivity.showTimeline,
    showOutbox: pdfArtifacts.showOutbox,
    selectedOutbox: pdfArtifacts.selectedOutbox,
    printOutbox: pdfArtifacts.printOutbox,
    refreshArtifactLocations: pdfArtifacts.refreshArtifactLocations,
    markWriterReady: writerHandoff.markWriterReady,
    markWriterFailed: writerHandoff.markWriterFailed,
    writerOpenReportedCase: writerHandoff.writerOpenReportedCase,
    initWriterHandoff: writerHandoff.initWriterHandoff,
    planBulkDue: deadlineAssignment.planBulkDue,
    showBulkDue: deadlineAssignment.showBulkDue,
    updateDueIndicators: deadlineAssignment.updateDueIndicators,
    duePanel: deadlineAssignment.duePanel,
    assignDue: deadlineAssignment.assignDue,
    toggleLibraryItem: itemSelection.toggleLibraryItem,
    depositComplete: citationWorkflow.depositComplete,
    initialCitationBody: citationWorkflow.initialCitationBody,
    citationDepositFault: citationWorkflow.citationDepositFault,
    editCitation: citationWorkflow.editCitation,
    commitCitationEdits: citationWorkflow.commitCitationEdits,
    authoringChecks: citationWorkflow.authoringChecks,
    citationReview: citationWorkflow.citationReview,
    workspaceTasks: workspaceTaskPresentation.workspaceTasks,
    localCaseFiles,
    draftSaveControls,
    caseWorkspaceActions,
    reinspectionEntry,
    reinspection,
    accelaImport,
    worksheetCheckPanel,
    resolvedCaseFields,
    accHM,
    accSerial,
    accWhen,
    accParcel,
    applyImportRule,
    accelaPanel,
    sqlReport,
    lookupPlanSignature,
    lookupCanOpen,
    remindersDue,
  };
}
