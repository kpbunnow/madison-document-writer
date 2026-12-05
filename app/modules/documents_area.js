/* Service area: Documents and history (moved from app_core.js, in its original order); see SERVICE-AREAS.md.
   Every cross-area dependency is declared once by app_core.js in `core`, grouped by the owning area. The area's own
   exported functions also arrive through `core`, so each call resolves app_core's exported binding as before. */
import { createRecoveryUI } from "./recovery_ui.js";
import { deferredServices } from "./deferred_services.js";
import { createCatalogForms, catalogKey } from "./catalog_forms.js";
import { createRecordHistory } from "./record_history.js";
import { fmtDate, fmtTime, longDate } from "./presentation_format.js";
import { createInspectionHistory, hasItemInspectionHistory } from "./inspection_history.js";
import { createCorrectionUI } from "./correction_ui.js";
import { createRecordActions } from "./record_actions.js";
import { evid, appendEvent } from "./record_event_log.js";
import { createWorkingPapers } from "./working_papers.js";
import { createCitationDrafts } from "./citation_drafts.js";
import { uid, MINDUE, CASEDIR_EXPECT, COMMITTED, storageMode } from "./app_base.js";
import { sourceDocFor, docCase, docInsp, eventsFor } from "./writer_queries.js";
import { createVisitRecording } from "./visit_recording.js";
import { createDocumentPrinting } from "./document_printing.js";
import { createDocumentDelivery } from "./document_delivery.js";
import { authFetch } from "./helper_transport.js";
import { createDocumentReadiness } from "./document_readiness.js";
import { addressProblem, agentLines, ccLines } from "./address_format.js";
import { createDocumentFeedback } from "./document_feedback.js";
import { createDocumentSources } from "./document_sources.js";
import { createCourtScheduling } from "./court_scheduling.js";
import { createCitationCharges } from "./citation_charges.js";
import { createDocumentRenderer } from "./document_render.js";
import { inspAt } from "./inspection_facts.js";
import { parseTime, validISO } from "./calendar.js";
import { createSavedWorkContext, createWorkspaceQueueContext, createLanguageDiscoveryContext } from "./app_view_contexts.js";
import { pdfTransferState } from "./pdf_artifacts.js";
import { caseNumberAllowed } from "./case_records.js";
import { allItems } from "./catalog_queries.js";
import { createDocumentPagination } from "./document_pagination.js";
import { unchangedCorrectionValue, unchangedCourtDate } from "./correction_comparison.js";

export function createDocumentsArea(core) {
  const { recordFormKey, isLocked, initialOrderCitation, docBody, docBlocks, citationPricingDate, structEditable } = core.wiring;
  const {
    cancelCaseLookup,
    ensureWalkContext,
    citationDepositFault,
    refreshArtifactLocations,
    validateAndStandardizeAddresses,
    authoringChecks,
    catalogDraftBlocked,
    attachCheckTargets,
    catalogDraftNotice,
  } = core.caseWork;
  const { render, priorCitations, printableHTML, printNotice } = core.screens;
  const { restoreWorkspaceBackup, saveDrafts, unissuedVisitFor, saveCaseFile } = core.storage;
  const {
    correctionVisitPatch,
    correctionChanges,
    correctionTypeAllowed,
    issueCorrection,
    publishDocument,
    correctionEligibility,
    commitAmendment,
    correctionChecks,
    lifecycleChecks,
  } = core.records;
  const { captureWork, toast, revisionPrintNote, documentItemHistory, citationNumber, nextCourtDate, applyDeposit, paginate, printJob, toastHold } =
    core.documents;
  const wiring = core.wiring;
  const caseWork = core.caseWork;
  const features = core.features;
  const screens = core.screens;
  const documents = core.documents;

  const recoveryUI = createRecoveryUI(
    deferredServices(
      {
        document: () => document,
        ENTRY_IDS: () => wiring.ENTRY_IDS,
        recordFormKey: () => recordFormKey,
        cancelCaseLookup: () => cancelCaseLookup,
        captureWork: () => captureWork,
        clearTimeout: () => clearTimeout,
        navigation: () => features.navigation,
        render: () => render,
        toast: () => toast,
        restoreWorkspaceBackup: () => restoreWorkspaceBackup,
        caseUnsaved: () => caseWork.caseUnsaved,
      },
      ["document", "ENTRY_IDS", "navigation"],
    ),
  );

  const catalogForms = createCatalogForms(deferredServices({ localStorage: () => localStorage }, ["localStorage"]));

  const recordHistory = createRecordHistory(deferredServices({ fmtDate: () => fmtDate }));

  const inspectionHistory = createInspectionHistory(deferredServices({ correctionVisitPatch: () => correctionVisitPatch }));

  const correctionUI = createCorrectionUI(
    deferredServices({ correctionChanges: () => correctionChanges, today: () => today, correctionTypeAllowed: () => correctionTypeAllowed }, [
      "today",
    ]),
  );

  const { correctionValueText } = correctionUI;
  const recordActions = createRecordActions(
    deferredServices({
      issueCorrection: () => issueCorrection,
      publishDocument: () => publishDocument,
      correctionEligibility: () => correctionEligibility,
      toast: () => toast,
      evid: () => evid,
      render: () => render,
      commitAmendment: () => commitAmendment,
    }),
  );

  const workingPapers = createWorkingPapers(
    deferredServices(
      { ensureWalkContext: () => ensureWalkContext, ENTRY_IDS: () => wiring.ENTRY_IDS, document: () => document, recordFormKey: () => recordFormKey },
      ["ENTRY_IDS", "document"],
    ),
  );

  const citationDrafts = createCitationDrafts(
    deferredServices(
      {
        priorCitations: () => priorCitations,
        uid: () => uid,
        today: () => today,
        citationNumber: () => citationNumber,
        fmtDate: () => fmtDate,
        nextCourtDate: () => nextCourtDate,
        applyDeposit: () => applyDeposit,
        saveDrafts: () => saveDrafts,
        depositStep: () => features.depositStep,
        sourceDocFor: () => sourceDocFor,
        unissuedVisitFor: () => unissuedVisitFor,
      },
      ["today", "depositStep"],
    ),
  );

  const visitRecording = createVisitRecording(
    deferredServices({
      appendEvent: () => appendEvent,
      saveDrafts: () => saveDrafts,
      toast: () => toast,
      fmtDate: () => fmtDate,
      render: () => render,
    }),
  );

  const documentPrinting = createDocumentPrinting(
    deferredServices(
      {
        fmtDate: () => fmtDate,
        today: () => today,
        document: () => document,
        citationDepositFault: () => citationDepositFault,
        documentHTML: () => documentHTML,
        snow: () => features.snow,
        printableHTML: () => printableHTML,
        paginate: () => paginate,
      },
      ["today", "document", "snow"],
    ),
  );

  const { documentFileName } = documentPrinting;
  const documentDelivery = createDocumentDelivery(
    deferredServices(
      {
        authFetch: () => authFetch,
        fmtDate: () => fmtDate,
        today: () => today,
        toast: () => toast,
        toastHold: () => toastHold,
        render: () => render,
        documentFileName: () => documentFileName,
        printJob: () => printJob,
        document: () => document,
        window: () => window,
        URL: () => URL,
        Blob: () => Blob,
        atob: () => atob,
        setTimeout: () => setTimeout,
        confirm: () => confirm,
        printNotice: () => printNotice,
        recordIntegrity: () => features.recordIntegrity,
        appendEvent: () => appendEvent,
        saveCaseFile: () => saveCaseFile,
        refreshArtifactLocations: () => refreshArtifactLocations,
      },
      ["today", "document", "window", "URL", "Blob", "recordIntegrity"],
    ),
  );

  const documentReadiness = createDocumentReadiness(
    deferredServices(
      {
        addressProblem: () => addressProblem,
        validateAndStandardizeAddresses: () => validateAndStandardizeAddresses,
        correctionChecks: () => correctionChecks,
        lifecycleChecks: () => lifecycleChecks,
        authoringChecks: () => authoringChecks,
        citationDepositFault: () => citationDepositFault,
        catalogDraftBlocked: () => catalogDraftBlocked,
        initialCitations: () => features.initialCitations,
        newDocuments: () => features.newDocuments,
        snow: () => features.snow,
        unchangedCorrectionValue: () => unchangedCorrectionValue,
        unchangedCourtDate: () => unchangedCourtDate,
        attachCheckTargets: () => attachCheckTargets,
        today: () => today,
      },
      ["initialCitations", "newDocuments", "snow", "today"],
    ),
  );

  const dep_checks = documentReadiness.checks;

  const documentFeedback = createDocumentFeedback(
    deferredServices({ A11Y: () => wiring.A11Y, isLocked: () => isLocked, document: () => document, Event: () => Event }, [
      "A11Y",
      "document",
      "Event",
    ]),
  );

  const documentSources = createDocumentSources(
    deferredServices(
      { snow: () => features.snow, initialOrderCitation: () => initialOrderCitation, docBody: () => docBody, docBlocks: () => docBlocks },
      ["snow"],
    ),
  );

  const courtScheduling = createCourtScheduling({
    get today() {
      return today;
    },
    nowMillis: () => Date.now(),
    random: () => Math.random(),
  });

  const citationCharges = createCitationCharges(
    deferredServices({ citationPricing: () => features.citationPricing, citationPricingDate: () => citationPricingDate, document: () => document }, [
      "citationPricing",
      "document",
    ]),
  );

  const { changeCharge } = citationCharges;

  const documentRenderer = createDocumentRenderer(
    deferredServices(
      {
        fmtDate: () => fmtDate,
        fmtTime: () => fmtTime,
        inspAt: () => inspAt,
        longDate: () => longDate,
        parseTime: () => parseTime,
        validISO: () => validISO,
        documentItemHistory: () => documentItemHistory,
        revisionPrintNote: () => revisionPrintNote,
        hasItemInspectionHistory: () => hasItemInspectionHistory,
        catalogDraftNotice: () => catalogDraftNotice,
        newDocuments: () => features.newDocuments,
        MINDUE: () => MINDUE,
        agentLines: () => agentLines,
        ccLines: () => ccLines,
        docBlocks: () => docBlocks,
        docBody: () => docBody,
        initialCitations: () => features.initialCitations,
        isLocked: () => isLocked,
        snow: () => features.snow,
        structEditable: () => structEditable,
        docCase: () => docCase,
        docInsp: () => docInsp,
        eventsFor: () => eventsFor,
      },
      ["newDocuments", "initialCitations", "snow"],
    ),
  );
  const { documentHTML, citationFaces } = documentRenderer;
  const { noticeHTML, citAmount, referralHistoryHTML } = documentRenderer;

  const app_savedworkContext = createSavedWorkContext(
    deferredServices(
      {
        caseUnsaved: () => caseWork.caseUnsaved,
        caseState: () => screens.caseState,
        recoveryStatusHTML: () => documents.recoveryStatusHTML,
        pdfTransferState: () => pdfTransferState,
        A11Y: () => wiring.A11Y,
        CASEDIR_EXPECT: () => CASEDIR_EXPECT,
        COMMITTED: () => COMMITTED,
        recordIntegrity: () => features.recordIntegrity,
        storageMode: () => storageMode,
      },
      ["caseUnsaved", "caseState", "recoveryStatusHTML", "pdfTransferState", "A11Y", "CASEDIR_EXPECT", "COMMITTED", "recordIntegrity", "storageMode"],
    ),
  );
  const app_workspacequeueContext = createWorkspaceQueueContext(
    deferredServices(
      {
        caseNumberAllowed: () => caseNumberAllowed,
        pdfTransferState: () => pdfTransferState,
        recordIntegrity: () => features.recordIntegrity,
        snow: () => features.snow,
      },
      ["caseNumberAllowed", "pdfTransferState", "recordIntegrity", "snow"],
    ),
  );
  const app_languagediscoveryContext = createLanguageDiscoveryContext(
    deferredServices(
      {
        allItems: () => allItems,
        shell: () => screens.shell,
        catalogKey: () => catalogKey,
        catalogItem: () => caseWork.catalogItem,
        catalogReviewPanel: () => caseWork.catalogReviewPanel,
        catalogStatus: () => caseWork.catalogStatus,
        catalogVisible: () => caseWork.catalogVisible,
        effectiveCatalog: () => caseWork.effectiveCatalog,
      },
      ["allItems", "shell", "catalogKey", "catalogItem", "catalogReviewPanel", "catalogStatus", "catalogVisible", "effectiveCatalog"],
    ),
  );

  const documentPagination = createDocumentPagination(
    deferredServices({ PAGE_PX: () => wiring.PAGE_PX, snow: () => features.snow, hasItemInspectionHistory: () => hasItemInspectionHistory }, [
      "PAGE_PX",
      "snow",
    ]),
  );
  // Retain the original mutable function binding used by the existing disclosure audit.

  const { contHead } = documentPagination;

  /* Feature interfaces are lazy: no service or later state is read during construction. */

  return {
    restoreWorkControls: recoveryUI.restoreWorkControls,
    saveAndContinue: recoveryUI.saveAndContinue,
    restoreWorkspaceFile: recoveryUI.restoreWorkspaceFile,
    renderRecoveryStatus: recoveryUI.renderRecoveryStatus,
    recoveryStatusHTML: recoveryUI.recoveryStatusHTML,
    recoveryModal: recoveryUI.recoveryModal,
    keepCatalogForms: catalogForms.keepCatalogForms,
    recordHistoryHTML: recordHistory.recordHistoryHTML,
    revisionPrintNote: recordHistory.revisionPrintNote,
    documentItemHistory: inspectionHistory.documentItemHistory,
    correctionDiffHTML: correctionUI.correctionDiffHTML,
    correctionPanel: correctionUI.correctionPanel,
    recordActionModal: correctionUI.recordActionModal,
    runFinalize: recordActions.runFinalize,
    voidDocument: recordActions.voidDocument,
    addRecordNote: recordActions.addRecordNote,
    reconcileDocument: recordActions.reconcileDocument,
    commitRecordAttempt: recordActions.commitRecordAttempt,
    captureWork: workingPapers.captureWork,
    citationTier: citationDrafts.citationTier,
    citationFromNotice: citationDrafts.citationFromNotice,
    needsInitialCitation: citationDrafts.needsInitialCitation,
    citationRecoveryPanel: citationDrafts.citationRecoveryPanel,
    recordReinspection: visitRecording.recordReinspection,
    printJob: documentPrinting.printJob,
    checkHelper: documentDelivery.checkHelper,
    emailDocument: documentDelivery.emailDocument,
    openIssuedCopy: documentDelivery.openIssuedCopy,
    filePdf: documentDelivery.filePdf,
    checks: documentReadiness.checks,
    toast: documentFeedback.toast,
    toastHold: documentFeedback.toastHold,
    toastUndo: documentFeedback.toastUndo,
    fillBlank: documentFeedback.fillBlank,
    activeBlocks: documentSources.activeBlocks,
    freezeSources: documentSources.freezeSources,
    nextCourtDate: courtScheduling.nextCourtDate,
    citationNumber: courtScheduling.citationNumber,
    changeChargeBasis: citationCharges.changeCharge,
    applyDeposit: citationCharges.applyDeposit,
    documentHTML,
    citationFaces,
    app_savedworkContext,
    app_workspacequeueContext,
    app_languagediscoveryContext,
    paginate: documentPagination.paginate,
    recoveryUI,
    catalogForms,
    recordHistory,
    inspectionHistory,
    correctionUI,
    recordActions,
    workingPapers,
    citationDrafts,
    visitRecording,
    documentPrinting,
    documentDelivery,
    documentFeedback,
    documentSources,
    courtScheduling,
    citationCharges,
    correctionValueText,
    documentFileName,
    dep_checks,
    changeCharge,
    noticeHTML,
    citAmount,
    referralHistoryHTML,
    contHead,
  };
}
