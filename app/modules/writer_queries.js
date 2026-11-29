import { citationOnlyItem } from "./citation_disposition.js";
import { recordCase } from "./record_sources.js";
/* Live workspace queries, not startup: never capture array references or initialize shared state here. */
import { workspaceState } from "./workspace_state.js";
import { INSPECTORS } from "./data/inspectors.js";
import { deliveredByCitation, frozenOf, isEffective, isHistoryDoc, ocOf, supplemental } from "./document_rules.js";
export const effectiveFiled = (d) => (deliveredByCitation(d) ? !!doc(d.issuanceGroup.citationId)?.filedAt : !!d?.filedAt);

export const kase = (id) => workspaceState.CASES.find((k) => k.id === id) || {};

export const insp = (id) => INSPECTORS.find((i) => i.id === id) || {};

export const doc = (id) => workspaceState.DOCS.find((d) => d.id === id);

export const docCase = (d) => recordCase(d, workspaceState.CASES);

export const docInsp = (d) =>
  d && d.correction ? insp(d.inspectorId) : (frozenOf(d) && frozenOf(d).inspector) || insp((d && d.inspectorId) || docCase(d).inspectorId);

/* Outlook is driven by the local helper rather than a mailto link, because a
   mailto cannot carry an attachment and the whole point is to send the PDF. */
/* Filing, printing and emailing all happen after the click that started
   them, and the screen does not wait: finalizing a notice with a citation
   ticked opens the citation immediately. The page and the filename are
   therefore captured together, up front, and that one job is what every
   later step works from — never whatever document is on screen by then. */
/* the finished document as a standalone page: what the printer sees and what
   the helper turns into the filed PDF */
/* Where documents are going, said on every screen. A case file held back
   because the browser wants permission is not something an inspector can be
   left to notice on their own. */
/* Written because a save that quietly goes to the wrong place is impossible to
   diagnose over the phone. Everything the storage layer knows, on one screen,
   plus a probe that actually writes a file and reports what happened. */
/* ---------- case files ----------
   No backend, so the exported JSON *is* the case record. It holds the case,
   every document written against it and every reinspection, so any inspector
   can open it off the shared drive and pick the work up. */
export const reinsp = (id) => workspaceState.REINSP.find((r) => r.id === id);

export const docsFor = (cid) => workspaceState.DOCS.filter((d) => d.caseId === cid);

/* Operation-local grouping for a synchronous Workspace calculation. Never retain it across renders or awaits.
   Buckets preserve document order and references; callers receive independent arrays just like docsFor. */
export function groupCaseDocuments(documents) {
  const groups = new Map();
  for (const d of documents) {
    if (!groups.has(d.caseId)) groups.set(d.caseId, []);
    groups.get(d.caseId).push(d);
  }
  return (cid) => (cid === cid ? (groups.get(cid) || []).slice() : []);
}

export const reinspFor = (cid) => workspaceState.REINSP.filter((r) => r.caseId === cid);

/* the document a reinspection is walked against: the newest one with items,
   which is the original notice on the first return visit and the extension
   after that */
export const draftDocFor = (cid, documents = docsFor(cid)) => documents.find((d) => d.draft) || null;

export const draftReinspFor = (cid) => workspaceState.REINSP.find((r) => r.draft && r.caseId === cid) || null;

// oldest notice on the case — the one the owner first received
export const originalNotice = (cid) =>
  docsFor(cid)
    .filter((d) => !d.draft && d.type === "notice" && d.items.length)
    .slice(-1)[0] || null;

/* caseId -> [event] */
export const eventsFor = (cid) =>
  (Object.hasOwn(workspaceState.EVENTS, cid) && workspaceState.EVENTS[cid]) ||
  Object.defineProperty(workspaceState.EVENTS, cid, { value: [], writable: true, enumerable: true, configurable: true })[cid];

export const checkpointFor = (cid) => (Object.hasOwn(workspaceState.SAVE_CHECKPOINTS, cid) ? workspaceState.SAVE_CHECKPOINTS[cid] : undefined);

/* ---------- replay ----------
   Rebuilds the published documents and reinspection record for a case. Drafts
   are not in here; they live only on this device until they are issued. */
/* Pure: an event list in, documents and visits out. Nothing global is read
   or written, so reporting can replay a file without loading it. */

export const openItems = (r) => {
  const src = doc(r.sourceDocId);
  return src ? src.items.filter((i) => !citationOnlyItem(i) && ocOf(r, i.id) && ocOf(r, i.id) !== "corrected" && ocOf(r, i.id) !== "withdrawn") : [];
};

export const doneItems = (r) => {
  const src = doc(r.sourceDocId);
  return src ? src.items.filter((i) => ocOf(r, i.id) === "corrected") : [];
};

export const unchecked = (r) => {
  const src = doc(r.sourceDocId);
  return src ? src.items.filter((i) => !ocOf(r, i.id)) : [];
};

/* The case is with the City Attorney now: it has an effective (issued, not voided or superseded) referral or
   referral update. Live state only; as-of projections, source-excluding correction checks and helper validation keep
   their own predicates. */
export const isReferredCase = (caseId) => docsFor(caseId).some((d) => isEffective(d) && isHistoryDoc(d));

const isRecordEvent = (e) =>
  /\.issued$/.test(e.type) || e.type === "document.voided" || e.type === "reinspection.recorded" || e.type === "document.served";

export const recordHead = (cid) =>
  eventsFor(cid)
    .filter(isRecordEvent)
    .map((e) => e.id)
    .sort();

export const correctionSource = (d) => (d && d.correction ? doc(d.correction.targetId) : null);

export const recordNow = (cid) => new Date(Math.max(Date.now(), ...eventsFor(cid).map((e) => Date.parse(e.at) + 1))).toISOString();

export function sourceDocFor(cid, documents = docsFor(cid)) {
  // Only a document that has actually been issued can be reinspected: it is
  // the numbered list the owner received. DOCS is newest first.
  const w = documents.filter((d) => !d.draft && !d.void && !d.superseded && d.items.length);
  return w.find((d) => !supplemental(d)) || w[0] || null;
}
