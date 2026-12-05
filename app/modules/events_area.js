/* Service area: Event owners (moved from app_core.js, in its original order); see SERVICE-AREAS.md.
   Every cross-area dependency is declared once by app_core.js in `core`, grouped by the owning area. The area's own
   exported functions also arrive through `core`, so each call resolves app_core's exported binding as before. */
import { startupState } from "./startup_state.js";
import { createUtilityEvents } from "./utility_events.js";
import { deferredServices } from "./deferred_services.js";
import { createRecoveryEvents } from "./recovery_events.js";
import { IDB_OK, storageMode, MINDUE } from "./app_base.js";
import { createCatalogEvents } from "./catalog_events.js";
import { catalogKey } from "./catalog_forms.js";
import { createSafetyEvents } from "./safety_events.js";
import { pdfTransferState } from "./pdf_artifacts.js";
import { createWorkflowEvents } from "./workflow_events.js";
import { timelineCategory } from "./case_activity.js";
import { validISO, parseDate, parseTime } from "./calendar.js";
import { createWorkspaceEvents } from "./workspace_events.js";
import { caseFile, caseNumberAllowed } from "./case_records.js";
import { caseFileName } from "./case_file_rules.js";
import { rnd12 } from "./record_ids.js";
import { createCitationEvents } from "./citation_events.js";
import { createDueDateEvents } from "./due_date_events.js";
import { activeDueTarget, dueContext, dueSelectedText, orderByDue } from "./deadline_assignment.js";
import { createOpenCaseList } from "./open_case_list.js";
import { createOpenCaseEvents } from "./open_case_events.js";
import { createImportEvents } from "./import_events.js";
import { createReinspectionEvents } from "./reinspection_events.js";
import { changeVisitDate } from "./worksheet_workflow.js";
import { createEditorEvents } from "./editor_events.js";
import { splitOwner } from "./mailing_rules.js";
import { createSpecialDocumentEvents } from "./special_document_events.js";
import { createCorrectionEvents } from "./correction_events.js";
import { itemHistory, itemInspectionHistory } from "./inspection_history.js";
import { createContactEvents } from "./contact_events.js";
import { unchangedCorrectionValue } from "./correction_comparison.js";

export function createEventsArea(core) {
  const {
    checks,
    toast,
    captureWork,
    restoreWorkspaceFile,
    saveAndContinue,
    citationFromNotice,
    filePdf,
    needsInitialCitation,
    printJob,
    keepCatalogForms,
    checkHelper,
    toastUndo,
    recordReinspection,
    fillBlank,
    openIssuedCopy,
    runFinalize,
    addRecordNote,
    reconcileDocument,
    voidDocument,
    emailDocument,
  } = core.documents;
  const {
    focusCheckTarget,
    highlightOpenChecks,
    worksheetChecks,
    scheduleDraftSave,
    discardDraft,
    keepChangedLocal,
    openChangedShared,
    downloadFile,
    adoptCatalogReview,
    catalogForm,
    catalogItem,
    catalogReplacementOptions,
    catalogReview,
    catalogSelection,
    catalogStatus,
    refreshCatalog,
    toggleLibraryItem,
    applyConflict,
    inspectLock,
    preflightCase,
    showHealth,
    showLock,
    showOutbox,
    showSafety,
    startReinspection,
  } = core.caseWork;
  const {
    persistWorkspacePatch,
    planBulkDue,
    printOutbox,
    refreshArtifactLocations,
    saveWorkflowPrefs,
    selectedOutbox,
    showBulkDue,
    showReminderDraft,
    showReminders,
    showTimeline,
    timelineRows,
    writerOpenReportedCase,
    caseUnsaved,
    clearCases,
    grantCaseFolder,
    linkCaseFolder,
    listCaseFolder,
    openFromFolder,
    pickCaseFile,
    rebuildIndex,
    removeCase,
    editCitation,
    assignDue,
    cancelCaseLookup,
    findDatabaseCase,
  } = core.caseWork2;
  const {
    screenImport,
    accelaFromShare,
    accelaPlan,
    acceptAccela,
    confirmDatabaseCase,
    openImportWorkspace,
    selectImportInspection,
    advanceWalk,
    clearWalk,
    docFromReinspection,
    ensureWalkContext,
    focusWalkItem,
    nextWalkItem,
    previousWalk,
    recordReinspectionOutcome,
    returnWalkDetails,
    skipWalkDetails,
    undoWalkOutcome,
    walkIdentity,
    updateDueIndicators,
    addCC,
    addEmail,
    recipientPreview,
    removeCC,
    removeEmail,
  } = core.caseWork3;
  const { validateAndStandardizeAddresses } = core.caseWork4;
  const { languageClick, refreshOverlay, renumber, refreshSheet, syncChip, moveItem, newDoc } = core.features;
  const { render, helperJSON, caseState, testWrite, renderKeep, printNotice } = core.screens;
  const {
    saveDrafts,
    downloadWorkspace,
    listRecovery,
    loadCaseFile,
    restorePreviousDraft,
    restoreRecovery,
    returnToWorksheet,
    selectRecovery,
    validateRecovery,
    backupUnfinished,
    flushPending,
    recoveryJobs,
    saveCaseFile,
    discardWorksheet,
  } = core.storage;
  const { recordFormKey, isLocked, structEditable, blockers, docBody } = core.wiring;
  const { publishDocument, commitAmendment, issueCorrection, correctionChanges, correctionTypeAllowed, startCorrection } = core.records;
  const features = core.features;
  const wiring = core.wiring;

  const utilityEvents = createUtilityEvents(
    deferredServices(
      {
        checks: () => checks,
        focusCheckTarget: () => focusCheckTarget,
        highlightOpenChecks: () => highlightOpenChecks,
        navigation: () => features.navigation,
        render: () => render,
        saveDrafts: () => saveDrafts,
        toast: () => toast,
        worksheetChecks: () => worksheetChecks,
      },
      ["navigation"],
    ),
  );
  const recoveryEvents = createRecoveryEvents({
    ui: deferredServices({ captureWork: () => captureWork, render: () => render, scheduleDraftSave: () => scheduleDraftSave, toast: () => toast }),
    recovery: deferredServices(
      {
        ENTRY_IDS: () => wiring.ENTRY_IDS,
        IDB_OK: () => IDB_OK,
        discardDraft: () => discardDraft,
        downloadWorkspace: () => downloadWorkspace,
        helperJSON: () => helperJSON,
        keepChangedLocal: () => keepChangedLocal,
        listRecovery: () => listRecovery,
        loadCaseFile: () => loadCaseFile,
        openChangedShared: () => openChangedShared,
        recordFormKey: () => recordFormKey,
        restorePreviousDraft: () => restorePreviousDraft,
        restoreRecovery: () => restoreRecovery,
        restoreWorkspaceFile: () => restoreWorkspaceFile,
        returnToWorksheet: () => returnToWorksheet,
        saveAndContinue: () => saveAndContinue,
        saveDrafts: () => saveDrafts,
        selectRecovery: () => selectRecovery,
        validateRecovery: () => validateRecovery,
      },
      ["ENTRY_IDS", "IDB_OK"],
    ),
    publication: deferredServices(
      {
        citationFromNotice: () => citationFromNotice,
        downloadFile: () => downloadFile,
        filePdf: () => filePdf,
        initialCitations: () => features.initialCitations,
        isLocked: () => isLocked,
        needsInitialCitation: () => needsInitialCitation,
        printJob: () => printJob,
        publishDocument: () => publishDocument,
      },
      ["initialCitations"],
    ),
  });
  const catalogEvents = createCatalogEvents(
    deferredServices(
      {
        adoptCatalogReview: () => adoptCatalogReview,
        catalogForm: () => catalogForm,
        catalogItem: () => catalogItem,
        catalogKey: () => catalogKey,
        catalogReplacementOptions: () => catalogReplacementOptions,
        catalogReview: () => catalogReview,
        catalogSelection: () => catalogSelection,
        catalogStatus: () => catalogStatus,
        helperJSON: () => helperJSON,
        keepCatalogForms: () => keepCatalogForms,
        languageClick: () => languageClick,
        refreshCatalog: () => refreshCatalog,
        refreshOverlay: () => refreshOverlay,
        render: () => render,
        renumber: () => renumber,
        saveDrafts: () => saveDrafts,
        snow: () => features.snow,
        structEditable: () => structEditable,
        toast: () => toast,
        toggleLibraryItem: () => toggleLibraryItem,
      },
      ["snow"],
    ),
  );
  const safetyEvents = createSafetyEvents(
    deferredServices(
      {
        A11Y: () => wiring.A11Y,
        applyConflict: () => applyConflict,
        backupUnfinished: () => backupUnfinished,
        caseState: () => caseState,
        commitAmendment: () => commitAmendment,
        flushPending: () => flushPending,
        helperJSON: () => helperJSON,
        inspectLock: () => inspectLock,
        pdfTransferState: () => pdfTransferState,
        preflightCase: () => preflightCase,
        recordIntegrity: () => features.recordIntegrity,
        recoveryJobs: () => recoveryJobs,
        refreshCatalog: () => refreshCatalog,
        render: () => render,
        saveCaseFile: () => saveCaseFile,
        saveDrafts: () => saveDrafts,
        showHealth: () => showHealth,
        showLock: () => showLock,
        showOutbox: () => showOutbox,
        showSafety: () => showSafety,
        startReinspection: () => startReinspection,
        toast: () => toast,
      },
      ["A11Y", "recordIntegrity"],
    ),
  );
  const workflowEvents = createWorkflowEvents(
    deferredServices(
      {
        checkHelper: () => checkHelper,
        downloadFile: () => downloadFile,
        helperJSON: () => helperJSON,
        navigation: () => features.navigation,
        persistWorkspacePatch: () => persistWorkspacePatch,
        planBulkDue: () => planBulkDue,
        printOutbox: () => printOutbox,
        refreshArtifactLocations: () => refreshArtifactLocations,
        render: () => render,
        saveWorkflowPrefs: () => saveWorkflowPrefs,
        selectedOutbox: () => selectedOutbox,
        showBulkDue: () => showBulkDue,
        showOutbox: () => showOutbox,
        showReminderDraft: () => showReminderDraft,
        showReminders: () => showReminders,
        showTimeline: () => showTimeline,
        timelineCategory: () => timelineCategory,
        timelineRows: () => timelineRows,
        toast: () => toast,
        validISO: () => validISO,
        writerOpenReportedCase: () => writerOpenReportedCase,
      },
      ["navigation"],
    ),
  );
  const workspaceEvents = createWorkspaceEvents({
    ui: deferredServices(
      {
        captureWork: () => captureWork,
        navigation: () => features.navigation,
        refreshOverlay: () => refreshOverlay,
        render: () => render,
        toast: () => toast,
      },
      ["navigation"],
    ),
    events: deferredServices(
      {
        catalogEvents: () => catalogEvents,
        citationEvents: () => citationEvents,
        contactEvents: () => contactEvents,
        correctionEvents: () => correctionEvents,
        editorEvents: () => editorEvents,
        importEvents: () => importEvents,
        recoveryEvents: () => recoveryEvents,
        reinspectionEvents: () => reinspectionEvents,
        workflowEvents: () => workflowEvents,
      },
      [
        "catalogEvents",
        "citationEvents",
        "contactEvents",
        "correctionEvents",
        "editorEvents",
        "importEvents",
        "recoveryEvents",
        "reinspectionEvents",
        "workflowEvents",
      ],
    ),
    cases: deferredServices({
      caseFile: () => caseFile,
      caseFileName: () => caseFileName,
      caseNumberAllowed: () => caseNumberAllowed,
      caseState: () => caseState,
      caseUnsaved: () => caseUnsaved,
      clearCases: () => clearCases,
      downloadFile: () => downloadFile,
      flushPending: () => flushPending,
      grantCaseFolder: () => grantCaseFolder,
      linkCaseFolder: () => linkCaseFolder,
      listCaseFolder: () => listCaseFolder,
      openFromFolder: () => openFromFolder,
      pickCaseFile: () => pickCaseFile,
      preflightCase: () => preflightCase,
      rebuildIndex: () => rebuildIndex,
      removeCase: () => removeCase,
      rnd12: () => rnd12,
      saveCaseFile: () => saveCaseFile,
      startReinspection: () => startReinspection,
      storageMode: () => storageMode,
      testWrite: () => testWrite,
    }),
  });
  const citationEvents = createCitationEvents(
    deferredServices(
      {
        depositStep: () => features.depositStep,
        editCitation: () => editCitation,
        initialCitations: () => features.initialCitations,
        isLocked: () => isLocked,
        refreshSheet: () => refreshSheet,
        render: () => render,
        saveDrafts: () => saveDrafts,
        scheduleDraftSave: () => scheduleDraftSave,
        structEditable: () => structEditable,
        syncChip: () => syncChip,
        dueDateEvents: () => dueDateEvents,
      },
      ["depositStep", "initialCitations", "dueDateEvents"],
    ),
  );
  const dueDateEvents = createDueDateEvents(
    deferredServices({
      activeDueTarget: () => activeDueTarget,
      assignDue: () => assignDue,
      dueContext: () => dueContext,
      dueSelectedText: () => dueSelectedText,
      isLocked: () => isLocked,
      orderByDue: () => orderByDue,
      render: () => render,
      renumber: () => renumber,
      saveDrafts: () => saveDrafts,
      scheduleDraftSave: () => scheduleDraftSave,
      structEditable: () => structEditable,
      toast: () => toast,
      toastUndo: () => toastUndo,
    }),
  );
  const openCaseList = createOpenCaseList(
    deferredServices({
      cancelCaseLookup: () => cancelCaseLookup,
      helperJSON: () => helperJSON,
      render: () => render,
      findDatabaseCase: () => findDatabaseCase,
    }),
  );
  /* The Import inspection screen with the open-case list above the case-number lookup. */
  const openCasesCard = () => (startupState.HELPER?.caseLookup ? openCaseList.card() : "");
  const importScreen = () => screenImport(openCaseList.card());
  const openCaseEvents = createOpenCaseEvents(deferredServices({ openCaseList: () => openCaseList }, ["openCaseList"]));
  const importEvents = createImportEvents(
    deferredServices({
      accelaFromShare: () => accelaFromShare,
      accelaPlan: () => accelaPlan,
      acceptAccela: () => acceptAccela,
      cancelCaseLookup: () => cancelCaseLookup,
      confirmDatabaseCase: () => confirmDatabaseCase,
      findDatabaseCase: () => findDatabaseCase,
      openImportWorkspace: () => openImportWorkspace,
      preflightCase: () => preflightCase,
      render: () => render,
      renderKeep: () => renderKeep,
      saveDrafts: () => saveDrafts,
      scheduleDraftSave: () => scheduleDraftSave,
      selectImportInspection: () => selectImportInspection,
    }),
  );
  const reinspectionEvents = createReinspectionEvents(
    deferredServices({
      advanceWalk: () => advanceWalk,
      changeVisitDate: () => changeVisitDate,
      clearWalk: () => clearWalk,
      discardWorksheet: () => discardWorksheet,
      docFromReinspection: () => docFromReinspection,
      ensureWalkContext: () => ensureWalkContext,
      focusWalkItem: () => focusWalkItem,
      nextWalkItem: () => nextWalkItem,
      preflightCase: () => preflightCase,
      previousWalk: () => previousWalk,
      recordReinspection: () => recordReinspection,
      recordReinspectionOutcome: () => recordReinspectionOutcome,
      render: () => render,
      renderKeep: () => renderKeep,
      returnWalkDetails: () => returnWalkDetails,
      saveCaseFile: () => saveCaseFile,
      saveDrafts: () => saveDrafts,
      scheduleDraftSave: () => scheduleDraftSave,
      skipWalkDetails: () => skipWalkDetails,
      startReinspection: () => startReinspection,
      toast: () => toast,
      undoWalkOutcome: () => undoWalkOutcome,
      walkIdentity: () => walkIdentity,
    }),
  );
  const editorEvents = createEditorEvents({
    ui: deferredServices({
      fillBlank: () => fillBlank,
      refreshSheet: () => refreshSheet,
      render: () => render,
      syncChip: () => syncChip,
      toast: () => toast,
      toastUndo: () => toastUndo,
    }),
    events: deferredServices(
      {
        catalogEvents: () => catalogEvents,
        citationEvents: () => citationEvents,
        contactEvents: () => contactEvents,
        correctionEvents: () => correctionEvents,
        importEvents: () => importEvents,
        reinspectionEvents: () => reinspectionEvents,
        workspaceEvents: () => workspaceEvents,
      },
      ["catalogEvents", "citationEvents", "contactEvents", "correctionEvents", "importEvents", "reinspectionEvents", "workspaceEvents"],
    ),
    actions: deferredServices(
      {
        MINDUE: () => MINDUE,
        blockers: () => blockers,
        captureWork: () => captureWork,
        grantCaseFolder: () => grantCaseFolder,
        initialCitations: () => features.initialCitations,
        isLocked: () => isLocked,
        issueCorrection: () => issueCorrection,
        moveItem: () => moveItem,
        newDoc: () => newDoc,
        newDocuments: () => features.newDocuments,
        openIssuedCopy: () => openIssuedCopy,
        parseDate: () => parseDate,
        parseTime: () => parseTime,
        preflightCase: () => preflightCase,
        printJob: () => printJob,
        printNotice: () => printNotice,
        refreshCatalog: () => refreshCatalog,
        renumber: () => renumber,
        runFinalize: () => runFinalize,
        saveDrafts: () => saveDrafts,
        scheduleDraftSave: () => scheduleDraftSave,
        splitOwner: () => splitOwner,
        structEditable: () => structEditable,
        unchangedCorrectionValue: () => unchangedCorrectionValue,
        updateDueIndicators: () => updateDueIndicators,
      },
      ["initialCitations", "newDocuments"],
    ),
  });
  const specialDocumentEvents = createSpecialDocumentEvents(deferredServices({ newDocuments: () => features.newDocuments }, ["newDocuments"]));
  const correctionEvents = createCorrectionEvents(
    deferredServices({
      addRecordNote: () => addRecordNote,
      commitAmendment: () => commitAmendment,
      correctionChanges: () => correctionChanges,
      correctionTypeAllowed: () => correctionTypeAllowed,
      docBody: () => docBody,
      downloadFile: () => downloadFile,
      isLocked: () => isLocked,
      issueCorrection: () => issueCorrection,
      itemHistory: () => itemHistory,
      itemInspectionHistory: () => itemInspectionHistory,
      preflightCase: () => preflightCase,
      reconcileDocument: () => reconcileDocument,
      render: () => render,
      saveDrafts: () => saveDrafts,
      scheduleDraftSave: () => scheduleDraftSave,
      startCorrection: () => startCorrection,
      toast: () => toast,
      voidDocument: () => voidDocument,
    }),
  );
  const contactEvents = createContactEvents(
    deferredServices({
      addCC: () => addCC,
      addEmail: () => addEmail,
      emailDocument: () => emailDocument,
      recipientPreview: () => recipientPreview,
      refreshOverlay: () => refreshOverlay,
      removeCC: () => removeCC,
      removeEmail: () => removeEmail,
      render: () => render,
      scheduleDraftSave: () => scheduleDraftSave,
      validateAndStandardizeAddresses: () => validateAndStandardizeAddresses,
    }),
  );

  return {
    correctionEvents,
    utilityEvents,
    recoveryEvents,
    catalogEvents,
    safetyEvents,
    workflowEvents,
    workspaceEvents,
    citationEvents,
    dueDateEvents,
    openCasesCard,
    importScreen,
    openCaseEvents,
    importEvents,
    reinspectionEvents,
    editorEvents,
    specialDocumentEvents,
  };
}
