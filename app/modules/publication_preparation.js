// @ts-check
import { citationOnlyClosureRequested, citationOnlyFollowup } from "./citation_disposition.js";
import { inspAt } from "./inspection_facts.js";
import { mailingDateMessage, mailingMaxDay, recordDay } from "../assets/shared.js";
import { stableJSON, clone, citationNumbersTaken } from "./record_values.js";
import { ISSUE_EVENT, REFERRED_ONLY } from "./document_types.js";
import { doc, reinsp, originalNotice, recordHead, recordNow, isReferredCase, docsFor, docInsp } from "./writer_queries.js";
import { isEffective, specialType, activeRestrictions } from "./document_rules.js";
import { validISO } from "./calendar.js";

/** @typedef {import("./contracts.js").DocumentRecord} DocumentRecord */
/** @typedef {import("./state.js").VisitRecord} VisitRecord */
/** A draft being issued; every draft carries its item list. @typedef {DocumentRecord & {items:import("./contracts.js").DocumentItem[],caseId:string}} PublicationDraft */
/** The services publication preparation uses, supplied lazily by core.
 * @typedef {{today:string|number|Date,worksheetFaults:(r:VisitRecord,type:string|undefined)=>Iterable<string>,sourceDocFor:(cid:string)=>DocumentRecord|null,
 * snow:{is:(d:PublicationDraft)=>boolean,lifecycle:(d:PublicationDraft)=>{ok:boolean,t:string}[]},
 * newDocuments:{specialLifecycle:(d:PublicationDraft)=>{ok:boolean,t:string}[],releaseVisit:(d:PublicationDraft)=>(VisitRecord & {sourceDocId?:string})|null|undefined},
 * cleanVisit:(r:VisitRecord)=>Record<string, unknown>,evid:()=>string,freezeSources:(d:PublicationDraft)=>DocumentRecord["frozen"],
 * initialCitations:{enabled:(d:PublicationDraft)=>boolean,group:(d:PublicationDraft,attempt:Record<string, unknown>)=>unknown}}} PublicationServices */
/* Lifecycle check phases. Each returns its faults in the order the single check produced them. */
/** @param {PublicationDraft} d @param {DocumentRecord|null|undefined} src @param {DocumentRecord|null} current @returns {string[]} */
function recordFaults(d, src, current) {
  const faults = [],
    first = originalNotice(d.caseId),
    baseline = d.expectedHead;
  if (Array.isArray(baseline) && stableJSON(baseline) !== stableJSON(recordHead(d.caseId)))
    faults.push("The case record changed after this draft began. Reopen the current case and review the draft before issuing.");
  if (!citationOnlyFollowup(d) && citationOnlyClosureRequested(d) && activeRestrictions(docsFor(d.caseId)).length)
    faults.push("Citation-only closure requires every occupancy restriction to be released first.");
  if (d.type === "notice" && first) faults.push("A case can have only one original notice. Use its correction history.");
  if (d.type !== "notice" && (!src || !isEffective(src) || !current || current.id !== src.id))
    faults.push("The follow-up must use the current issued document.");
  return faults;
}

/** @param {PublicationDraft} d @param {DocumentRecord|null|undefined} src @param {VisitRecord|null|undefined} r @returns {string[]} */
function followUpFaults(d, src, r) {
  const faults = [];
  if (src && (src.type === "compliance" || (src.items ?? []).every((i) => i.withdrawn)))
    faults.push("This case is completed; start a new case for new observations.");
  if (d.type !== "notice" && !r && !(d.type === "citation" && src && src.type === "notice"))
    faults.push("This follow-up needs its recorded inspection.");
  return faults;
}

/** @param {PublicationServices} services @param {PublicationDraft} d @param {VisitRecord|null|undefined} r @returns {string[]} */
function visitFaults(services, d, r) {
  if (!r) return [];
  const faults = [...services.worksheetFaults(r, d.type)];
  if (r.sourceDocId !== d.fromDocId) faults.push("The document and inspection have different source documents.");
  if (d.inspDate !== r.date || (d.inspTime || "") !== (r.time || "")) faults.push("Review the inspection: its date/time differs from this document.");
  return faults;
}

/** @param {PublicationDraft} d @param {DocumentRecord|null|undefined} src @returns {string[]} */
function itemFaults(d, src) {
  const faults = [];
  if (src && stableJSON((src.items ?? []).map((i) => String(i.no))) !== stableJSON(d.items.map((i) => String(i.no))))
    faults.push("Every issued item must retain its number and order through the follow-up.");
  return faults;
}

/** @param {PublicationDraft} d @returns {string[]} */
function referralFaults(d) {
  const faults = [];
  if (d.type !== "notice" && REFERRED_ONLY.indexOf(String(d.type)) < 0 && isReferredCase(d.caseId))
    faults.push("A referred case permits only referral updates or compliance.");
  if (d.type === "referralUpdate" && !isReferredCase(d.caseId)) faults.push("Issue the initial referral before a referral update.");
  return faults;
}

/** @param {PublicationServices} services @param {PublicationDraft} d @returns {string[]} */
function citationFaults(services, d) {
  if (d.type !== "citation") return [];
  const faults = [],
    numbers = d.items
      .filter((i) => i.cite && !i.withdrawn)
      .map((i) => (d.cits || {})[String(i.id)]?.num)
      .flatMap((n) => (typeof n === "string" && n ? [n] : []));
  if (citationNumbersTaken(docsFor(d.caseId), numbers))
    faults.push("Each new citation needs a unique citation number. Corrections retain their existing number.");
  d.items
    .filter((i) => i.cite && !i.withdrawn)
    .forEach((i) => {
      const issued = (d.cits || {})[String(i.id)]?.issued;
      if (typeof issued !== "string" || !validISO(issued) || issued < inspAt(d).date || issued > recordDay(services.today))
        faults.push("Citation issue dates must be between the inspection and today.");
    });
  return faults;
}

/** @param {PublicationDraft} d @returns {string[]} */
function mailingFaults(d) {
  const mailed = d.mailed;
  return typeof mailed === "string" && validISO(mailed) && (mailed < inspAt(d).date || mailed > mailingMaxDay(String(d.type)))
    ? [mailingDateMessage(String(d.type))]
    : [];
}

// Preparation consumes current facts; it does not confirm, persist or file an issuance.
/** @param {PublicationServices} services */
export function createPublicationPreparation(services) {
  /** @param {PublicationDraft|null|undefined} d */
  function lifecycleChecks(d) {
    if (d && d.initialPreview) return [];
    if (!d || !d.draft || d.correction) return [];
    if (services.snow.is(d)) return services.snow.lifecycle(d);
    if (specialType(d.type)) return services.newDocuments.specialLifecycle(d);
    const src = d.fromDocId ? doc(d.fromDocId) : null,
      r = d.fromReinspId ? reinsp(d.fromReinspId) : null;
    const faults = [
      ...recordFaults(d, src, services.sourceDocFor(d.caseId)),
      ...followUpFaults(d, src, r),
      ...visitFaults(services, d, r),
      ...itemFaults(d, src),
      ...referralFaults(d),
      ...citationFaults(services, d),
      ...mailingFaults(d),
    ];
    return [...new Set(faults)].map((t) => ({ ok: false, t }));
  }

  /** @param {PublicationDraft} d */
  function makePublication(d) {
    const r = d.fromReinspId ? reinsp(d.fromReinspId) : null;
    const base = recordHead(d.caseId),
      events = [];
    let at = Date.parse(recordNow(d.caseId));
    if (r && r.draft) {
      const snapshot = services.cleanVisit(r);
      snapshot.docId = d.id;
      events.push({
        id: services.evid(),
        at: new Date(at++).toISOString(),
        by: r.inspectorId,
        type: "reinspection.recorded",
        payload: { reinspId: r.id, reinspection: snapshot, sourceDocId: r.sourceDocId, expectedHead: base, lifecycle: 1 },
      });
    }
    const release = services.newDocuments.releaseVisit(d);
    if (release)
      events.push({
        id: services.evid(),
        at: new Date(at++).toISOString(),
        by: release.inspectorId,
        type: "reinspection.recorded",
        payload: {
          reinspId: release.id,
          reinspection: release,
          sourceDocId: release.sourceDocId,
          expectedHead: base.concat(events.map((e) => e.id)).sort(),
          lifecycle: 1,
        },
      });
    const snap = clone(d);
    ["draft", "pendingAmendment", "publicationEvents", "expectedHead", "publicationError", "emailSelection"].forEach((k) => delete snap[k]);
    snap.status = "Final";
    snap.authoringVersion = Math.max(11, snap.authoringVersion || 0);
    delete snap.dueWork;
    delete snap.selectionCache;
    snap.frozen = services.freezeSources(d);
    if (d.type === "notice") {
      snap.cits = {};
      delete snap.initialCitationId;
    }
    const attempt = {
      id: services.evid(),
      at: new Date(at).toISOString(),
      by: docInsp(d).id,
      type: ISSUE_EVENT[String(d.type)],
      payload: {
        docId: d.id,
        snapshot: snap,
        fromReinspId: d.fromReinspId || "",
        fromDocId: d.fromDocId || "",
        expectedHead: base.concat(events.map((e) => e.id)).sort(),
        lifecycle: 1,
      },
    };
    d.publicationEvents = events;
    return services.initialCitations.enabled(d) ? services.initialCitations.group(d, attempt) : attempt;
  }
  return { lifecycleChecks, makePublication };
}
