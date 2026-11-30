/* Service area: Records, publication and correction (moved from app_core.js, in its original order).
   Every cross-area dependency is declared once by app_core.js in `core`, grouped by the owning area.
   Function dependencies are deferred forwarders and resolve their owner when called; feature-owner
   values are read through `features` at their original use checkpoint. */
import { deferredServices } from "./deferred_services.js";
import { uid, COMMITTED } from "./app_base.js";
import { evid } from "./record_event_log.js";
import { sourceDocFor } from "./writer_queries.js";
import { hasItemInspectionHistory } from "./inspection_history.js";
import { cleanVisit } from "./worksheet_workflow.js";
import { caseFile, project, rememberSaved, mergeCaseEvents } from "./case_records.js";
import { createCorrectionPreparation } from "./correction_preparation.js";
import { createCorrectionWorkflow } from "./correction_workflow.js";
import { createPublicationPreparation } from "./publication_preparation.js";
import { createPublicationWorkflow } from "./publication_workflow.js";
import { createRecordCommit } from "./record_commit.js";

export function createRecordsArea(core) {
  const { toast, freezeSources, printJob, filePdf, emailDocument, needsInitialCitation, documentItemHistory } = core.documents;
  const { saveDrafts, idbSet, worksheetFaults } = core.storage;
  const { helperJSON, render, revealIssuedCase, focusIssuedCase } = core.screens;
  const { writeSummary, commitCitationEdits, refreshCatalog, validateAndStandardizeAddresses } = core.caseWork;
  const { blockers, docBody, docBlocks } = core.wiring;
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
  const { commitAmendment } = recordCommit;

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
  const { lifecycleChecks } = publicationPreparation;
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
  const { publishDocument, publicationPanel } = publicationWorkflow;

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
  const { correctionChanges, correctionEligibility, correctionChecks, correctionTypeAllowed, correctionVisitPatch } = correctionPreparation;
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
  const { startCorrection, issueCorrection } = correctionWorkflow;

  return {
    makePublication,
    makeCorrectionAttempt,
    commitAmendment,
    lifecycleChecks,
    publishDocument,
    publicationPanel,
    correctionChanges,
    correctionEligibility,
    correctionChecks,
    correctionTypeAllowed,
    correctionVisitPatch,
    startCorrection,
    issueCorrection,
  };
}
