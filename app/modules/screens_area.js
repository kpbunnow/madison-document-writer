/* Service area: Screens and shell (moved from app_core.js, in its original order); see SERVICE-AREAS.md.
   Every cross-area dependency is declared once by app_core.js in `core`, grouped by the owning area. The area's own
   exported functions also arrive through `core`, so each call resolves app_core's exported binding as before. */
import { createHelperRequests } from "./helper_requests.js";
import { deferredServices } from "./deferred_services.js";
import { createCaseSummaryAdapter } from "./case_summary_adapter.js";
import { createWorkspaceShell } from "./workspace_shell.js";
import { createBrowserPrinting } from "./browser_printing.js";
import { createStorageStatus } from "./storage_status.js";
import { FS_OK, IDB_OK, CASEDIR_EXPECT, storageMode } from "./app_base.js";
import { createStorageProbe } from "./storage_probe.js";
import { createCaseStatus } from "./case_status.js";
import { createCitationHistory } from "./citation_history.js";
import { createWorkspaceScreen } from "./workspace_screen.js";
import { createLanguageShortcuts } from "./language_shortcuts.js";
import { createWorkspaceJump } from "./workspace_jump.js";
import { createReinspectionBatch } from "./reinspection_batch.js";
import { createLanguageViews } from "./language_views.js";
import { createScreenOverlays } from "./screen_overlays.js";
import { createAppScreens } from "./app_screens.js";

export function createScreensArea(core) {
  const { refreshOverlay, reviewModalHTML, editorEnhance, enhanceDialog, paintEditorPreview, screenWrite } = core.features;
  const {
    app_savedworkContext,
    toast,
    app_workspacequeueContext,
    recoveryStatusHTML,
    toastUndo,
    app_languagediscoveryContext,
    checks,
    correctionDiffHTML,
    recordActionModal,
    recoveryModal,
    restoreWorkControls,
  } = core.documents;
  const {
    grantCaseFolder,
    remindersPanel,
    workspaceTasks,
    recordReinspectionOutcome,
    caseUnsaved,
    checkRowHTML,
    importWindowHTML,
    recipientPreview,
    sharedChangeModal,
    ensureWalkContext,
    highlightOpenChecks,
    scheduleDraftSave,
    screenReinspect,
    updateSaveStatus,
    walkIdentity,
  } = core.caseWork;
  const { writeToFolder, unissuedVisitFor, saveDrafts } = core.storage;
  const { openCasesCard, importScreen } = core.events;
  const { isLocked } = core.wiring;
  const { helperJSON, shell, storageReport, reindexReport, render, caseState, screenCases, screenLibrary, pickerHTML, overlayHTML } = core.screens;
  const features = core.features;
  const wiring = core.wiring;

  const helperRequests = createHelperRequests(deferredServices({ recordIntegrity: () => features.recordIntegrity }, ["recordIntegrity"]));

  const caseSummaryAdapter = createCaseSummaryAdapter(deferredServices({ recordIntegrity: () => features.recordIntegrity }, ["recordIntegrity"]));

  const workspaceShell = createWorkspaceShell(
    deferredServices(
      { navigation: () => features.navigation, recordIntegrity: () => features.recordIntegrity, app_savedworkContext: () => app_savedworkContext },
      ["navigation", "recordIntegrity"],
    ),
  );

  const browserPrinting = createBrowserPrinting(
    deferredServices(
      { document: () => document, window: () => window, URL: () => URL, Blob: () => Blob, setTimeout: () => setTimeout, toast: () => toast },
      ["document", "window", "URL", "Blob"],
    ),
  );

  const storageStatus = createStorageStatus({
    get window() {
      return typeof window !== "undefined" ? window : undefined;
    },
    get FS_OK() {
      return FS_OK;
    },
    get IDB_OK() {
      return IDB_OK;
    },
    get CASEDIR_EXPECT() {
      return CASEDIR_EXPECT;
    },
    storageMode: (...args) => storageMode(...args),
  });

  const storageProbe = createStorageProbe(
    deferredServices({
      toast: () => toast,
      grantCaseFolder: () => grantCaseFolder,
      helperJSON: () => helperJSON,
      writeToFolder: () => writeToFolder,
      render: () => render,
    }),
  );

  const caseStatus = createCaseStatus(
    deferredServices({ snow: () => features.snow, today: () => today, unissuedVisitFor: () => unissuedVisitFor }, ["snow", "today"]),
  );

  const citationHistory = createCitationHistory(deferredServices({ today: () => today }, ["today"]));

  const workspaceScreen = createWorkspaceScreen(
    deferredServices(
      {
        app_workspacequeueContext: () => app_workspacequeueContext,
        caseState: () => caseState,
        document: () => document,
        openCasesCard: () => openCasesCard,
        recoveryStatusHTML: () => recoveryStatusHTML,
        remindersPanel: () => remindersPanel,
        shell: () => shell,
        workspaceTasks: () => workspaceTasks,
      },
      ["document"],
    ),
  );

  createLanguageShortcuts(deferredServices({ refreshOverlay: () => refreshOverlay }));
  createWorkspaceJump();
  createReinspectionBatch(
    deferredServices({
      recordReinspectionOutcome: () => recordReinspectionOutcome,
      toastUndo: () => toastUndo,
      saveDrafts: () => saveDrafts,
      render: () => render,
    }),
  );
  const languageViews = createLanguageViews(deferredServices({ app_languagediscoveryContext: () => app_languagediscoveryContext }));

  const screenOverlays = createScreenOverlays(
    deferredServices(
      {
        CASEDIR_EXPECT: () => CASEDIR_EXPECT,
        blockers: () => wiring.blockers,
        caseUnsaved: () => caseUnsaved,
        checkRowHTML: () => checkRowHTML,
        checks: () => checks,
        correctionDiffHTML: () => correctionDiffHTML,
        importWindowHTML: () => importWindowHTML,
        initialCitations: () => features.initialCitations,
        pickerHTML: () => pickerHTML,
        recipientPreview: () => recipientPreview,
        recordActionModal: () => recordActionModal,
        recoveryModal: () => recoveryModal,
        reindexReport: () => reindexReport,
        reviewModalHTML: () => reviewModalHTML,
        sharedChangeModal: () => sharedChangeModal,
        storageReport: () => storageReport,
        today: () => today,
      },
      ["CASEDIR_EXPECT", "blockers", "initialCitations", "today"],
    ),
  );

  const appScreens = createAppScreens(
    deferredServices(
      {
        A11Y: () => wiring.A11Y,
        IDB_OK: () => IDB_OK,
        app_languagediscoveryContext: () => app_languagediscoveryContext,
        document: () => document,
        editorEnhance: () => editorEnhance,
        enhanceDialog: () => enhanceDialog,
        ensureWalkContext: () => ensureWalkContext,
        highlightOpenChecks: () => highlightOpenChecks,
        isLocked: () => isLocked,
        location: () => location,
        navigation: () => features.navigation,
        newDocuments: () => features.newDocuments,
        overlayHTML: () => overlayHTML,
        paintEditorPreview: () => paintEditorPreview,
        restoreWorkControls: () => restoreWorkControls,
        scheduleDraftSave: () => scheduleDraftSave,
        screenCases: () => screenCases,
        screenImport: () => importScreen,
        screenLibrary: () => screenLibrary,
        screenReinspect: () => screenReinspect,
        screenWrite: () => screenWrite,
        updateSaveStatus: () => updateSaveStatus,
        walkIdentity: () => walkIdentity,
        window: () => window,
      },
      ["A11Y", "IDB_OK", "document", "location", "navigation", "newDocuments", "window"],
    ),
  );

  return {
    helperJSON: helperRequests.helperJSON,
    summarize: caseSummaryAdapter.summarize,
    shell: workspaceShell.shell,
    printableHTML: browserPrinting.printableHTML,
    printNotice: browserPrinting.printNotice,
    storageReport: storageStatus.storageReport,
    reindexReport: storageStatus.reindexReport,
    testWrite: storageProbe.testWrite,
    caseState: caseStatus.caseState,
    priorCitations: citationHistory.priorCitations,
    revealIssuedCase: workspaceScreen.revealIssuedCase,
    focusIssuedCase: workspaceScreen.focusIssuedCase,
    screenCases: workspaceScreen.screenCases,
    screenLibrary: languageViews.screenLibrary,
    pickerHTML: languageViews.pickerHTML,
    overlayHTML: screenOverlays.overlayHTML,
    render: appScreens.render,
    renderKeep: appScreens.renderKeep,
    workspaceShell,
    caseStatus,
  };
}
