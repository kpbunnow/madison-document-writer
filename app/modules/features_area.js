/* Service area: Feature owners (moved from app_core.js, in its original order); see SERVICE-AREAS.md.
   Every cross-area dependency is declared once by app_core.js in `core`, grouped by the owning area. The area's own
   exported functions also arrive through `core`, so each call resolves app_core's exported binding as before. */
import { editorState } from "./editor_state.js";
import { startupState } from "./startup_state.js";
import { workspaceState } from "./workspace_state.js";
import { createEditorScreens } from "./editor_screens.js";
import { deferredServices } from "./deferred_services.js";
import { uid } from "./app_base.js";
import { fmtDate, esc } from "./presentation_format.js";
import { filingPanel } from "./working_papers.js";
import { initSnow } from "./snow_cases.js";
import { validISO } from "./calendar.js";
import { initAdministration } from "./administration.js";
import { initReviewedLibrary } from "./reviewed_library.js";
import { initNewDocuments } from "./new_documents.js";
import { inspAt } from "./inspection_facts.js";
import { evid } from "./record_event_log.js";
import { sourceDocFor, kase, doc } from "./writer_queries.js";
import { initCitationPricing } from "./citation_pricing.js";
import { lookupForf, chargeChoices, choosesCharge } from "./citation_charges.js";
import { initDepositStep } from "./deposit_step.js";
import { initInitialCitations } from "./initial_citations.js";
import { initNavigation } from "./navigation.js";
import { uiIcon } from "./ui_icons.js";
import { createLanguageActions } from "./language_actions.js";
import { catalogKey } from "./catalog_forms.js";
import { initRecordIntegrity } from "./record_integrity.js";
import { initAddressParser } from "./address_parser.js";

export function createFeaturesArea(core) {
  const {
    toast,
    paginate,
    checks,
    citationRecoveryPanel,
    correctionPanel,
    recordHistoryHTML,
    documentHTML,
    citationFaces,
    app_savedworkContext,
    app_languagediscoveryContext,
    citationNumber,
    nextCourtDate,
    commitRecordAttempt,
    changeChargeBasis,
    saveAndContinue,
    applyDeposit,
    dep_checks,
    freezeSources,
    citationTier,
    captureWork,
    keepCatalogForms,
  } = core.documents;
  const { shell, screenCases, render, overlayHTML, helperJSON, renderKeep } = core.screens;
  const {
    highlightOpenChecks,
    scheduleDraftSave,
    checkRowHTML,
    citationReview,
    duePanel,
    docFromReinspection,
    citationDepositFault,
    cancelCaseLookup,
    catalogForm,
    catalogItem,
    catalogReview,
    refreshCatalog,
  } = core.caseWork;
  const { isLocked, structEditable, docBody, citationPricingDate } = core.wiring;
  const { saveDrafts, worksheetFaults } = core.storage;
  const { correctionEligibility, publicationPanel } = core.records;
  const { editorSync, newDoc, refreshSheet, refreshOverlay } = core.features;
  const wiring = core.wiring;

  const editorScreens = createEditorScreens({
    ui: deferredServices(
      {
        toast: () => toast,
        shell: () => shell,
        highlightOpenChecks: () => highlightOpenChecks,
        screenCases: () => screenCases,
        render: () => render,
        overlayHTML: () => overlayHTML,
        A11Y: () => wiring.A11Y,
        paginate: () => paginate,
      },
      ["A11Y"],
    ),
    edit: deferredServices({
      saveDrafts: () => saveDrafts,
      scheduleDraftSave: () => scheduleDraftSave,
      isLocked: () => isLocked,
      structEditable: () => structEditable,
      uid: () => uid,
    }),
    record: deferredServices(
      {
        checks: () => checks,
        fmtDate: () => fmtDate,
        checkRowHTML: () => checkRowHTML,
        citationRecoveryPanel: () => citationRecoveryPanel,
        correctionEligibility: () => correctionEligibility,
        correctionPanel: () => correctionPanel,
        filingPanel: () => filingPanel,
        recordHistoryHTML: () => recordHistoryHTML,
        publicationPanel: () => publicationPanel,
        citationReview: () => citationReview,
        duePanel: () => duePanel,
        initialCitations: () => initialCitations,
        newDocuments: () => newDocuments,
        recordIntegrity: () => recordIntegrity,
        snow: () => snow,
        documentHTML: () => documentHTML,
        citationFaces: () => citationFaces,
        app_savedworkContext: () => app_savedworkContext,
        app_languagediscoveryContext: () => app_languagediscoveryContext,
      },
      ["initialCitations", "newDocuments", "recordIntegrity", "snow"],
    ),
  });

  const { editorReadiness, readinessText, reviewConcernsHTML } = editorScreens;

  const snow = initSnow(
    deferredServices(
      {
        citationNumber: () => citationNumber,
        fmtDate: () => fmtDate,
        nextCourtDate: () => nextCourtDate,
        toast: () => toast,
        validISO: () => validISO,
        helperJSON: () => helperJSON,
        saveDrafts: () => saveDrafts,
        scheduleDraftSave: () => scheduleDraftSave,
        renderKeep: () => renderKeep,
        render: () => render,
        refreshSheet: () => refreshSheet,
        citationPricing: () => citationPricing,
        initialCitations: () => initialCitations,
        isLocked: () => isLocked,
        uid: () => uid,
      },
      ["citationPricing", "initialCitations"],
    ),
  );
  const administration = initAdministration(
    deferredServices(
      {
        toast: () => toast,
        helperJSON: () => helperJSON,
        saveDrafts: () => saveDrafts,
        render: () => render,
        A11Y: () => wiring.A11Y,
        citationPricing: () => citationPricing,
        isLocked: () => isLocked,
        snow: () => snow,
        navigation: () => navigation,
      },
      ["A11Y", "citationPricing", "snow", "navigation"],
    ),
  );
  const libraryReview = initReviewedLibrary();
  const newDocuments = initNewDocuments(
    deferredServices(
      {
        fmtDate: () => fmtDate,
        inspAt: () => inspAt,
        toast: () => toast,
        validISO: () => validISO,
        evid: () => evid,
        shell: () => shell,
        sourceDocFor: () => sourceDocFor,
        saveDrafts: () => saveDrafts,
        scheduleDraftSave: () => scheduleDraftSave,
        screenCases: () => screenCases,
        renderKeep: () => renderKeep,
        render: () => render,
        commitRecordAttempt: () => commitRecordAttempt,
        worksheetFaults: () => worksheetFaults,
        newDoc: () => newDoc,
        docFromReinspection: () => docFromReinspection,
        refreshSheet: () => refreshSheet,
        docBody: () => docBody,
        isLocked: () => isLocked,
        snow: () => snow,
        uid: () => uid,
      },
      ["snow"],
    ),
  );
  const citationPricing = initCitationPricing(
    deferredServices(
      {
        inspAt: () => inspAt,
        lookupForf: () => lookupForf,
        toast: () => toast,
        renderKeep: () => renderKeep,
        citationPricingDate: () => citationPricingDate,
        isLocked: () => isLocked,
        libraryReview: () => libraryReview,
        snow: () => snow,
      },
      ["libraryReview", "snow"],
    ),
  );
  const depositStep = initDepositStep(
    deferredServices(
      {
        changeChargeBasis: () => changeChargeBasis,
        chargeChoices: () => chargeChoices,
        choosesCharge: () => choosesCharge,
        toast: () => toast,
        saveDrafts: () => saveDrafts,
        scheduleDraftSave: () => scheduleDraftSave,
        saveAndContinue: () => saveAndContinue,
        citationDepositFault: () => citationDepositFault,
        render: () => render,
        citationPricing: () => citationPricing,
        citationPricingDate: () => citationPricingDate,
        isLocked: () => isLocked,
      },
      ["citationPricing"],
    ),
  );
  const initialCitations = initInitialCitations(
    deferredServices(
      {
        applyDeposit: () => applyDeposit,
        dep_checks: () => dep_checks,
        citationNumber: () => citationNumber,
        fmtDate: () => fmtDate,
        freezeSources: () => freezeSources,
        inspAt: () => inspAt,
        nextCourtDate: () => nextCourtDate,
        evid: () => evid,
        citationTier: () => citationTier,
        citationReview: () => citationReview,
        editorSync: () => editorSync,
        citationFaces: () => citationFaces,
        citationPricing: () => citationPricing,
        libraryReview: () => libraryReview,
        uid: () => uid,
      },
      ["citationPricing", "libraryReview"],
    ),
  );
  const navigation = initNavigation(
    deferredServices(
      {
        toast: () => toast,
        shell: () => shell,
        saveDrafts: () => saveDrafts,
        uiIcon: () => uiIcon,
        render: () => render,
        captureWork: () => captureWork,
        cancelCaseLookup: () => cancelCaseLookup,
        WRITER_READY_WAIT: () => wiring.WRITER_READY_WAIT,
      },
      ["WRITER_READY_WAIT"],
    ),
  );
  const languageClick = createLanguageActions(
    deferredServices(
      {
        catalogKey: () => catalogKey,
        keepCatalogForms: () => keepCatalogForms,
        catalogForm: () => catalogForm,
        catalogItem: () => catalogItem,
        catalogReview: () => catalogReview,
        refreshCatalog: () => refreshCatalog,
        render: () => render,
        refreshOverlay: () => refreshOverlay,
        navigation: () => navigation,
      },
      ["navigation"],
    ),
  );
  const recordIntegrity = initRecordIntegrity({
    editor: editorState,
    startup: startupState,
    workspace: workspaceState,
    kase: (...args) => kase(...args),
    doc: (...args) => doc(...args),
    esc: (...args) => esc(...args),
    helperJSON: (...args) => helperJSON(...args),
    render: () => render(),
  });
  const addressParser = initAddressParser(
    deferredServices(
      {
        toast: () => toast,
        helperJSON: () => helperJSON,
        saveDrafts: () => saveDrafts,
        render: () => render,
        A11Y: () => wiring.A11Y,
        recordIntegrity: () => recordIntegrity,
        uid: () => uid,
      },
      ["A11Y", "recordIntegrity"],
    ),
  );

  return {
    editorSync: editorScreens.editorSync,
    renumber: editorScreens.renumber,
    moveItem: editorScreens.moveItem,
    newDoc: editorScreens.newDoc,
    reviewModalHTML: editorScreens.reviewModalHTML,
    screenWrite: editorScreens.screenWrite,
    editorEnhance: editorScreens.editorEnhance,
    refreshSheet: editorScreens.refreshSheet,
    paintEditorPreview: editorScreens.paintEditorPreview,
    syncChip: editorScreens.syncChip,
    refreshOverlay: editorScreens.refreshOverlay,
    enhanceDialog: editorScreens.enhanceDialog,
    snow,
    administration,
    libraryReview,
    newDocuments,
    citationPricing,
    depositStep,
    initialCitations,
    navigation,
    recordIntegrity,
    addressParser,
    editorScreens,
    editorReadiness,
    readinessText,
    reviewConcernsHTML,
    languageClick,
  };
}
