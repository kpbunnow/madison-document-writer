// @ts-check
import { citationOnlyItem } from "./citation_disposition.js";
import { recordCase } from "./record_sources.js";
/* Live workspace queries, not startup: never capture array references or initialize shared state here. */
import { workspaceState } from "./workspace_state.js";
import { INSPECTORS } from "./data/inspectors.js";
/** @typedef {import("./contracts.js").DocumentRecord} DocumentRecord */
/** @typedef {import("./state.js").CaseRecord} CaseRecord */
import { deliveredByCitation, frozenOf, isEffective, isHistoryDoc, ocOf, supplemental } from "./document_rules.js";
/** @param {DocumentRecord|null|undefined} d */
export const effectiveFiled = (d) => (deliveredByCitation(d) ? !!doc(d?.issuanceGroup?.citationId)?.filedAt : !!d?.filedAt);

/** @param {unknown} id @returns {Partial<CaseRecord>} */
export const kase = (id) => workspaceState.CASES.find((k) => k.id === id) || {};

/** @typedef {typeof INSPECTORS[number]} Inspector */
/** @param {unknown} id @returns {Partial<Inspector>} */
export const insp = (id) => INSPECTORS.find((i) => i.id === id) || {};

/** @param {unknown} id */
export const doc = (id) => workspaceState.DOCS.find((d) => d.id === id);

/** @param {DocumentRecord|null|undefined} d */
export const docCase = (d) => recordCase(d, workspaceState.CASES);

/** @param {DocumentRecord|null|undefined} d */
export const docInsp = (d) => (d && d.correction ? insp(d.inspectorId) : frozenOf(d)?.inspector || insp(d?.inspectorId || docCase(d).inspectorId));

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
/** @param {unknown} id */
export const reinsp = (id) => workspaceState.REINSP.find((r) => r.id === id);

/** @param {unknown} cid */
export const docsFor = (cid) => workspaceState.DOCS.filter((d) => d.caseId === cid);

/* Operation-local grouping for a synchronous Workspace calculation. Never retain it across renders or awaits.
   Buckets preserve document order and references; callers receive independent arrays just like docsFor. */
/** @param {DocumentRecord[]} documents @returns {(cid:unknown)=>DocumentRecord[]} */
export function groupCaseDocuments(documents) {
  /** @type {Map<unknown, DocumentRecord[]>} */
  const groups = new Map();
  for (const d of documents) {
    const group = groups.get(d.caseId) || [];
    if (!groups.has(d.caseId)) groups.set(d.caseId, group);
    group.push(d);
  }
  return (cid) => (cid === cid ? (groups.get(cid) || []).slice() : []);
}

/** @param {unknown} cid */
export const reinspFor = (cid) => workspaceState.REINSP.filter((r) => r.caseId === cid);

/* the document a reinspection is walked against: the newest one with items,
   which is the original notice on the first return visit and the extension
   after that */
/** @param {unknown} cid @param {DocumentRecord[]} [documents] */
export const draftDocFor = (cid, documents = docsFor(cid)) => documents.find((d) => d.draft) || null;

/** @param {unknown} cid */
export const draftReinspFor = (cid) => workspaceState.REINSP.find((r) => r.draft && r.caseId === cid) || null;

// oldest notice on the case — the one the owner first received
/** @param {unknown} cid */
export const originalNotice = (cid) =>
  docsFor(cid)
    .filter((d) => !d.draft && d.type === "notice" && d.items?.length)
    .slice(-1)[0] || null;

/* caseId -> [event] */
/** @param {string} cid @returns {import("./contracts.js").CaseEvent[]} */
export const eventsFor = (cid) =>
  (Object.hasOwn(workspaceState.EVENTS, cid) && workspaceState.EVENTS[cid]) ||
  Object.defineProperty(workspaceState.EVENTS, cid, { value: [], writable: true, enumerable: true, configurable: true })[cid];

/** @param {string} cid */
export const checkpointFor = (cid) => (Object.hasOwn(workspaceState.SAVE_CHECKPOINTS, cid) ? workspaceState.SAVE_CHECKPOINTS[cid] : undefined);

/* ---------- replay ----------
   Rebuilds the published documents and reinspection record for a case. Drafts
   are not in here; they live only on this device until they are issued. */
/* Pure: an event list in, documents and visits out. Nothing global is read
   or written, so reporting can replay a file without loading it. */

/** @typedef {import("./state.js").VisitRecord} VisitRecord */
/** @param {VisitRecord} r */
export const openItems = (r) => {
  const src = doc(r.sourceDocId);
  return src
    ? (src.items ?? []).filter(
        (i) => !citationOnlyItem(i) && ocOf(r, String(i.id)) && ocOf(r, String(i.id)) !== "corrected" && ocOf(r, String(i.id)) !== "withdrawn",
      )
    : [];
};

/** @param {VisitRecord} r */
export const doneItems = (r) => {
  const src = doc(r.sourceDocId);
  return src ? (src.items ?? []).filter((i) => ocOf(r, String(i.id)) === "corrected") : [];
};

/** @param {VisitRecord} r */
export const unchecked = (r) => {
  const src = doc(r.sourceDocId);
  return src ? (src.items ?? []).filter((i) => !ocOf(r, String(i.id))) : [];
};

/* The case is with the City Attorney now: it has an effective (issued, not voided or superseded) referral or
   referral update. Live state only; as-of projections, source-excluding correction checks and helper validation keep
   their own predicates. */
/** @param {unknown} caseId */
export const isReferredCase = (caseId) => docsFor(caseId).some((d) => isEffective(d) && isHistoryDoc(d));

/** @param {import("./contracts.js").CaseEvent} e */
const isRecordEvent = (e) =>
  /\.issued$/.test(e.type) || e.type === "document.voided" || e.type === "reinspection.recorded" || e.type === "document.served";

/** @param {string} cid */
export const recordHead = (cid) =>
  eventsFor(cid)
    .filter(isRecordEvent)
    .map((e) => e.id)
    .sort();

/** @param {DocumentRecord|null|undefined} d */
export const correctionSource = (d) => (d && d.correction ? doc(d.correction.targetId) : null);

/** @param {string} cid */
export const recordNow = (cid) => new Date(Math.max(Date.now(), ...eventsFor(cid).map((e) => Date.parse(e.at) + 1))).toISOString();

/** @param {unknown} cid @param {DocumentRecord[]} [documents] */
export function sourceDocFor(cid, documents = docsFor(cid)) {
  // Only a document that has actually been issued can be reinspected: it is
  // the numbered list the owner received. DOCS is newest first.
  const w = documents.filter((d) => !d.draft && !d.void && !d.superseded && d.items?.length);
  return w.find((d) => !supplemental(d)) || w[0] || null;
}
