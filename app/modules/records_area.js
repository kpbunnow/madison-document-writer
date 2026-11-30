/* Service area: Records, publication and correction (moved from app_core.js, in its original order); see SERVICE-AREAS.md.
   Every cross-area dependency is declared once by app_core.js in `core`, grouped by the owning area. The area's own
   exported functions also arrive through `core`, so each call resolves app_core's exported binding as before. */
import { createRecordCommit } from "./record_commit.js";
import { deferredServices } from "./deferred_services.js";
import { caseFile, mergeCaseEvents, project, rememberSaved } from "./case_records.js";
import { COMMITTED, uid } from "./app_base.js";
import { createPublicationPreparation } from "./publication_preparation.js";
import { sourceDocFor } from "./writer_queries.js";
import { cleanVisit } from "./worksheet_workflow.js";
import { evid } from "./record_event_log.js";
import { createPublicationWorkflow } from "./publication_workflow.js";
import { createCorrectionPreparation } from "./correction_preparation.js";
import { hasItemInspectionHistory } from "./inspection_history.js";
import { createCorrectionWorkflow } from "./correction_workflow.js";

export function createRecordsArea(core) {
  const { toast, freezeSources, printJob, filePdf, emailDocument, needsInitialCitation, documentItemHistory } = core.documents;
  const { saveDrafts, idbSet, worksheetFaults } = core.storage;
  const { helperJSON, render, revealIssuedCase, focusIssuedCase } = core.screens;
  const { writeSummary, commitCitationEdits, refreshCatalog, validateAndStandardizeAddresses } = core.caseWork;
  const { blockers, docBody, docBlocks } = core.wiring;
  const { commitAmendment, correctionEligibility } = core.records;
  const features = core.features;

  const recordCommit = createRecordCommit(
    deferredServices(
      {
        toast: () => toast,
        saveDrafts: () => saveDrafts,
        caseFile: () => caseFile,
        COMMITTED: () => COMMITTED,
        helperJSON: () => helperJSON,
        mergeCaseEvents: () => mergeCaseEvents,
        project: () => project,
        rememberSaved: () => rememberSaved,
        idbSet: () => idbSet,
        writeSummary: () => writeSummary,
        render: () => render,
      },
      ["COMMITTED"],
    ),
  );

  const publicationPreparation = createPublicationPreparation(
    deferredServices(
      {
        snow: () => features.snow,
        newDocuments: () => features.newDocuments,
        sourceDocFor: () => sourceDocFor,
        worksheetFaults: () => worksheetFaults,
        today: () => today,
        cleanVisit: () => cleanVisit,
        evid: () => evid,
        freezeSources: () => freezeSources,
        initialCitations: () => features.initialCitations,
      },
      ["snow", "newDocuments", "today", "initialCitations"],
    ),
  );

  const { makePublication } = publicationPreparation;

  const publicationWorkflow = createPublicationWorkflow(
    deferredServices(
      {
        recordIntegrity: () => features.recordIntegrity,
        toast: () => toast,
        commitCitationEdits: () => commitCitationEdits,
        saveDrafts: () => saveDrafts,
        render: () => render,
        refreshCatalog: () => refreshCatalog,
        initialCitations: () => features.initialCitations,
        citationPricing: () => features.citationPricing,
        blockers: () => blockers,
        makePublication: () => makePublication,
        commitAmendment: () => commitAmendment,
        printJob: () => printJob,
        filePdf: () => filePdf,
        emailDocument: () => emailDocument,
        needsInitialCitation: () => needsInitialCitation,
        revealIssuedCase: () => revealIssuedCase,
        focusIssuedCase: () => focusIssuedCase,
      },
      ["recordIntegrity", "initialCitations", "citationPricing"],
    ),
  );

  const correctionPreparation = createCorrectionPreparation(
    deferredServices(
      {
        validateAndStandardizeAddresses: () => validateAndStandardizeAddresses,
        freezeSources: () => freezeSources,
        hasItemInspectionHistory: () => hasItemInspectionHistory,
        documentItemHistory: () => documentItemHistory,
        evid: () => evid,
        today: () => today,
      },
      ["today"],
    ),
  );

  const { makeCorrectionAttempt } = correctionPreparation;

  const correctionWorkflow = createCorrectionWorkflow({
    correctionEligibility: (...args) => correctionEligibility(...args),
    uid: (...args) => uid(...args),
    get today() {
      return today;
    },
    docBody: (...args) => docBody(...args),
    docBlocks: (...args) => docBlocks(...args),
    saveDrafts: (...args) => saveDrafts(...args),
    render: (...args) => render(...args),
    toast: (...args) => toast(...args),
    get recordIntegrity() {
      return features.recordIntegrity;
    },
    commitCitationEdits: (...args) => commitCitationEdits(...args),
    get citationPricing() {
      return features.citationPricing;
    },
    blockers: (...args) => blockers(...args),
    makeCorrectionAttempt: (...args) => makeCorrectionAttempt(...args),
    commitAmendment: (...args) => commitAmendment(...args),
    printJob: (...args) => printJob(...args),
    filePdf: (...args) => filePdf(...args),
    emailDocument: (...args) => emailDocument(...args),
    scrollTo: (...args) => window.scrollTo(...args),
  });

  return {
    commitAmendment: recordCommit.commitAmendment,
    lifecycleChecks: publicationPreparation.lifecycleChecks,
    publishDocument: publicationWorkflow.publishDocument,
    publicationPanel: publicationWorkflow.publicationPanel,
    correctionChanges: correctionPreparation.correctionChanges,
    correctionEligibility: correctionPreparation.correctionEligibility,
    correctionChecks: correctionPreparation.correctionChecks,
    correctionTypeAllowed: correctionPreparation.correctionTypeAllowed,
    correctionVisitPatch: correctionPreparation.correctionVisitPatch,
    startCorrection: correctionWorkflow.startCorrection,
    issueCorrection: correctionWorkflow.issueCorrection,
    makePublication,
    makeCorrectionAttempt,
  };
}
