/* Explicit record facts in, derived report facts out. No workspace, UI, clock or I/O dependencies. */
import { citationOnlyClosed } from "./citation_disposition.js";
import { SUMMARY_VERSION, normParcel, recordDay } from "../assets/shared.js";
import { SCHEMA, STATUS_OF } from "./document_types.js";
import { isEffective, activeRestrictions, supplemental, isSnowCase } from "./document_rules.js";
import { byTime } from "./record_values.js";
import { respondentKey } from "./citation_policy.js";
import { isSnowDocument } from "./record_sources.js";
import { caseFileName } from "./case_file_rules.js";
import { replayEvent, linkVoids } from "./case_projection_replay.js";
import { issuedDay, starts } from "./case_projection_dates.js";
import {
  citationRows,
  restrictionRows,
  conditionalExtensionRows,
  snowInspectionRows,
  visitRows,
  documentRows,
  correctionRows,
  referralRows,
} from "./case_projection_rows.js";
import { citationClosureDay, violationRow } from "./case_projection_violations.js";
// Moved with their rules; importers keep reading them from the projection.
export { libType, libEntry, reportSectionSignature, violationType, continuingItemsForVisits } from "./case_projection_violations.js";

export function replayEvents(list) {
  const evs = (list || []).slice().sort(byTime);
  const state = { docs: [], reins: [], voided: Object.create(null) };
  evs.forEach((ev) => replayEvent(state, ev));
  linkVoids(state.docs, state.voided);
  return { documents: state.docs.reverse(), reinspections: state.reins }; // newest document first
}

function rosterNames(f, INSPECTORS) {
  const roster = (f.inspectors || []).concat(INSPECTORS);
  return (id) => (roster.find((i) => i.id === id) || {}).name || "";
}

function documentFacts(st) {
  const docs = st.documents.slice().reverse(); // oldest first
  const live = docs.filter(isEffective);
  const notice = docs.find((d) => d.type === "notice" && d.items.length) || null;
  const noticeActive = live.some((d) => d.type === "notice" && d.items.length);
  const restrictions = activeRestrictions(live);
  const withItems = live.filter((d) => d.items.length && !supplemental(d));
  const lastItems = withItems[withItems.length - 1] || null;
  const lastDoc = live[live.length - 1] || null;
  const comp = lastItems && lastItems.type === "compliance" ? lastItems : null;
  const everReferred = live.some((d) => d.type === "referral");
  return { docs, live, notice, noticeActive, restrictions, lastItems, lastDoc, comp, everReferred };
}

const allWithdrawn = (lastItems) => !!(lastItems && lastItems.items.length && lastItems.items.every((i) => i.withdrawn));
const releasedRestriction = (lastDoc, lastItems) => lastDoc.type === "noOccupancy" && lastDoc.special?.mode === "release" && !lastItems;

/* The status of an issued case once snow citations and occupancy restrictions are ruled out. */
function issuedStatus({ lastItems, lastDoc, comp, everReferred }) {
  if (allWithdrawn(lastItems)) return "Withdrawn";
  if (comp || citationOnlyClosed(lastItems)) return "Closed";
  if (everReferred) return "Referred";
  if (releasedRestriction(lastDoc, lastItems)) return "Restriction released";
  return STATUS_OF[(lastItems || lastDoc).type] || (lastItems || lastDoc).type;
}

function caseStatus(k, { restrictions, lastItems, lastDoc, comp, everReferred }) {
  if (isSnowCase(k) && lastDoc) return "Cited – snow";
  if (restrictions.length) return "Occupancy restricted";
  if (!lastDoc) return "Not issued";
  return issuedStatus({ lastItems, lastDoc, comp, everReferred });
}

/* a reissue re-records its visit; the visit it replaced no longer counts */
function activeVisits(reinspections, docs) {
  const superseded = Object.create(null);
  reinspections.forEach((r) => {
    if (!r.replaces) return;
    const vd = docs.find((d) => d.id === r.replaces);
    if (vd && vd.fromReinspId) superseded[vd.fromReinspId] = 1;
  });
  return reinspections.filter((r) => !superseded[r.id]).sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1));
}

function itemNumbers(docs) {
  const noOf = {};
  docs.forEach((d) =>
    d.items.forEach((it) => {
      noOf[d.id + ":" + it.id] = String(it.no || "");
    }),
  );
  return noOf;
}

const zipCode = (k) => (/\b(\d{5})(?:-\d{4})?\s*$/.exec(String(k.siteCity || "")) || [])[1] || "";

function caseIdentity(k, zip, nameOf) {
  return {
    caseType: k.caseType || "",
    number: k.number || "",
    address: k.address || "",
    siteCity: k.siteCity || "",
    zip: zip,
    parcel: k.parcel || "",
    parcelKey: normParcel(k.parcel),
    description: k.description || "",
    inspectorId: k.inspectorId || "",
    inspector: nameOf(k.inspectorId),
    opened: k.date || "",
  };
}

function caseStanding(k, facts, status) {
  const { live, notice, noticeActive, lastDoc, comp } = facts;
  return {
    noticeIssued: notice ? issuedDay(live.find((d) => d.type === "notice") || notice) : "",
    noticeActive: noticeActive,
    status: noticeActive || live.length ? status : notice ? "Withdrawn" : "Not issued",
    closedOn:
      isSnowCase(k) && lastDoc?.filedAt && lastDoc.frozen?.snowCloseOnFiling !== false
        ? recordDay(lastDoc.filedAt)
        : comp
          ? starts(comp)
          : citationOnlyClosed(facts.lastItems)
            ? citationClosureDay(facts.lastItems, facts.docs)
            : "",
  };
}

function caseOwnership(k, printed) {
  return {
    ownerAddressKey: respondentKey(k),
    owner: k.owner || printed.owner || "",
    ownerAddr: (k.ownerAddr || printed.ownerAddr || []).slice(),
    historic: !!k.historic,
    landmark: !!k.landmark,
  };
}

export function summarizeRecord(f, { inspectors: INSPECTORS, library: LIBRARY, cases, integrity, build: BUILD, written }) {
  const k = f["case"] || {},
    st = replayEvents(f.events || []);
  const nameOf = rosterNames(f, INSPECTORS);
  const facts = documentFacts(st);
  const { docs, live, notice, restrictions, lastItems, lastDoc } = facts;
  const status = caseStatus(k, facts);
  // Current case grouping follows reviewed case metadata; each document retains its printed owner.
  const printed = (lastDoc && lastDoc.frozen && lastDoc.frozen.case) || k;
  const visits = activeVisits(st.reinspections, docs);
  const noOf = itemNumbers(docs);
  const citations = citationRows(live, nameOf);
  const snowFirst = isSnowCase(k) ? docs.find((d) => isSnowDocument(d, cases)) : null;
  const ctx = { docs, visits, noOf, lastItems, citations, LIBRARY };
  const violations = ((notice || snowFirst)?.items || []).map((it) => violationRow(ctx, it));
  const zip = zipCode(k);
  return {
    format: "madison-case-summary",
    summaryVersion: SUMMARY_VERSION,
    schema: f.schema || SCHEMA,
    integrity: integrity,
    build: BUILD,
    written: written,
    sourceFile: caseFileName(k),
    eventCount: (f.events || []).length,
    case: { ...caseIdentity(k, zip, nameOf), ...caseStanding(k, facts, status), ...caseOwnership(k, printed) },
    restrictions: restrictionRows(restrictions),
    conditionalExtensions: conditionalExtensionRows(live),
    violations: violations,
    snowInspections: snowInspectionRows(live, cases, nameOf),
    visits: visitRows(visits, noOf, nameOf),
    documents: documentRows(docs, nameOf),
    corrections: correctionRows(f, nameOf),
    citations: citations,
    referrals: referralRows(live, k, nameOf),
  };
}
