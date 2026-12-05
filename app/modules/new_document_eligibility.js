/* New-document eligibility and issue lifecycle faults (moved from new_documents.js in original order). */
import { allowedByStatus, REFERRED_MESSAGE } from "./new_document_rules.js";
import { supplemental, isEffective } from "./document_rules.js";
import { doc, docsFor, openItems, unchecked, isReferredCase, recordHead } from "./writer_queries.js";
import { stableJSON } from "./record_values.js";

/* Eligibility and lifecycle faults are calculated from an explicit view of lookups (documentEligibilityLookups,
   lifecycleLookups). Each lookup reads the live workspace at the original point and in the original order; the
   expected-head, worksheet and source checks still run on every attempt. */
export function allCorrectedFault(rule, open) {
  return (
    "The Accela status is " +
    rule.status +
    ", but item" +
    (open.length > 1 ? "s " : " ") +
    open.map((i) => i.no).join(", ") +
    (open.length > 1 ? " are" : " is") +
    " not marked Corrected. Correct the results, or correct the status in Accela and import this inspection again."
  );
}

export function statusFaultFor(r, type, view) {
  const rule = r.importRule;
  if (!rule) return "";
  if (!allowedByStatus(r).includes(type)) return "The Accela status " + rule.status + " calls for " + rule.label + ".";
  const open = view.openItems(r);
  if (rule.allCorrected && open.length) return allCorrectedFault(rule, open);
  if (rule.cite && !open.some((i) => r.results[i.id]?.cite))
    return "The Accela status is Citation, but no item is marked for citation. Mark the items to cite, or correct the status in Accela and import this inspection again.";
  return "";
}

export function nothingOutstandingFor(r, view) {
  return view.unchecked(r).length
    ? "Mark a result on every violation item of the worksheet first; none is outstanding yet."
    : "Every violation item on this inspection is already corrected or withdrawn.";
}

export function eligibilityTypeFault(r, type) {
  if (type === "notice") return "Official Notice is created from an initial imported inspection.";
  if (type === "reinspectionNotice" && r.importRule?.doc !== "reinspectionNotice")
    return "Reinspection Notice is created from an imported Reinspection or No Fee Reinspection result.";
  return "";
}

export function eligibilityIssuedFault(r, type, view) {
  const issued = view.documentsOf(r.caseId).filter((d) => !d.draft && d.fromReinspId === r.id);
  if (issued.some((d) => d.type === type)) return "This inspection already has that action. Open the existing document.";
  if (!supplemental({ type }) && issued.some((d) => !supplemental(d)))
    return "This inspection already has a primary follow-up. Add a compatible scoped order.";
  return "";
}

export function eligibilityOutstandingFault(r, type, open, referred, view) {
  if (referred && !["referralUpdate", "compliance"].includes(type)) return REFERRED_MESSAGE;
  if (type === "compliance" && open.length) return "Some violation items remain outstanding.";
  if (!supplemental({ type }) && type !== "compliance" && !open.length) return nothingOutstandingFor(r, view);
  if (type === "citation" && !open.some((i) => r.results[i.id]?.cite)) return "Select the outstanding items to cite on the worksheet.";
  return "";
}

// Why a document of `type` cannot be written from visit `r`, in the original refusal order; "" when it can.
export function eligibilityFor(r, type, view) {
  const fault = statusFaultFor(r, type, view);
  if (fault) return fault;
  const src = view.documentOf(r.sourceDocId),
    open = view.openItems(r),
    referred = view.isReferred(r.caseId);
  return (
    eligibilityTypeFault(r, type) ||
    (!src || !isEffective(src) ? "The inspection source is no longer effective." : "") ||
    eligibilityIssuedFault(r, type, view) ||
    eligibilityOutstandingFault(r, type, open, referred, view)
  );
}

// The live reads eligibility uses.
export function documentEligibilityLookups() {
  return { documentOf: doc, documentsOf: docsFor, openItems, unchecked, isReferred: isReferredCase };
}

export function eligibility(r, type) {
  return eligibilityFor(r, type, documentEligibilityLookups());
}

export function lifecycleSourceChanged(current, src, d, r) {
  return current && src && current.id !== src.id && !(supplemental(d) && r && current.fromReinspId === r.id);
}

export function lifecycleSourceFaults(view, d, src, r) {
  const faults = [];
  if (!src || !isEffective(src)) faults.push("The factual source is no longer effective.");
  if (lifecycleSourceChanged(view.currentSource(d.caseId), src, d, r)) faults.push("The source changed. Review the current case before issuing.");
  if (d.administrativeAction && d.type !== "noOccupancy" && src?.type === "compliance")
    faults.push("A completed case cannot receive a new extension or ordinary enforcement action.");
  return faults;
}

export function lifecycleVisitMatchFaults(view, d, src, r) {
  if (!r) return d.administrativeAction ? [] : ["Select the actual inspection for this action."];
  const faults = [...view.worksheetFaults(r)];
  if (r.sourceDocId !== src?.id || d.inspDate !== r.date || d.inspTime !== r.time) faults.push("The action must match its recorded inspection.");
  return faults;
}

export function lifecycleVisitFaults(view, d, src, r) {
  const faults = lifecycleVisitMatchFaults(view, d, src, r);
  if (src && stableJSON(d.items.map((i) => [i.srcItemId, i.no])) !== stableJSON(src.items.map((i) => [i.id, i.no])))
    faults.push("Retain every source item identity, number and order.");
  if (r) {
    const why = eligibilityFor(r, d.type, view);
    if (why) faults.push(why);
  }
  return faults;
}

// Every lifecycle fault blocking an issue attempt; the expected-head comparison is made on every attempt.
export function lifecycleFaultList(d, src, r, view) {
  const faults = [];
  if (stableJSON(d.expectedHead) !== stableJSON(view.head(d.caseId)))
    faults.push("The case changed after this draft began. Review the current case before issuing.");
  if (d.initialAction) {
    if (view.documentsOf(d.caseId).some((x) => isEffective(x) && !supplemental(x))) faults.push("Use the current issued case facts for this action.");
  } else faults.push(...lifecycleSourceFaults(view, d, src, r), ...lifecycleVisitFaults(view, d, src, r));
  return faults;
}

// The live reads lifecycle checks use; services are resolved when each lookup is called.
export function lifecycleLookups(services) {
  return {
    ...documentEligibilityLookups(),
    head: recordHead,
    currentSource: (caseId) => services.sourceDocFor(caseId),
    worksheetFaults: (r) => services.worksheetFaults(r),
  };
}

export function lifecycleFaults(services, d, src, r) {
  return lifecycleFaultList(d, src, r, lifecycleLookups(services));
}
