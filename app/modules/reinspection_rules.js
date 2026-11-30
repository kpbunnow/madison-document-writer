/* Reinspection check-target and narrative helpers that read no services or editor state. */
import { validCaseNumber } from "../assets/shared.js";
import { docCase, doc } from "./writer_queries.js";
import { citSelector } from "./presentation_format.js";
import { DOC_TYPES, OUTCOMES } from "./document_types.js";

const FOLLOWUP_TYPES = ["extension", "citation", "referral", "referralUpdate", "compliance", "reinspectionNotice"];

function attachIdentityCheckTargets(d, t, add) {
  if (/registered agent/.test(t)) ["name", "addr", "city"].forEach((f) => add('[data-agent="' + f + '"]', "Registered agent " + f, "contacts"));
  else if (/mailing block/.test(t)) add('[data-case="ownerBlock"]', "Mailing block");
  else if (/case number/.test(t)) {
    if (!validCaseNumber(docCase(d).number)) add('[data-case="number"]', "Case number");
    if (!docCase(d).address) add('[data-case="address"]', "Property address");
  } else if (/signing/.test(t)) add('[data-doc="inspectorId"]', "Signing inspector");
  else if (/explain the error/.test(t)) add("#correction-reason", "Correction reason");
  else if (/amendment instructions/.test(t)) add("#correction-external", "Amendment reference");
  else if (/original action date/.test(t)) add("#correction-action-date", "Original action date");
  else return false;
  return true;
}

function depositCheckFields(cc) {
  return [
    "depositMode",
    "ord",
    ...(cc.depositMode === "total" ? ["amount"] : ["base", "cc"]),
    ...(cc.depositMode && cc.depositMode !== "schedule" ? ["depositSource"] : []),
  ];
}

// The citation fields a check message is about; an unspecific message names every empty required field.
function citationCheckFields(t, cc) {
  if (/court date/.test(t)) return ["courtDate"];
  if (/badge|officer/.test(t)) return ["deptId"];
  if (/unique citation|citation number/.test(t)) return ["num"];
  if (/issue dates/.test(t)) return ["issued"];
  if (/deposit/.test(t)) return depositCheckFields(cc);
  return ["num", "courtDate", "amount", "ord", "desc"].filter((f) => !String(cc[f] || "").trim());
}

function attachCitationCheckTargets(d, t, add) {
  d.items
    .filter((i) => i.cite && !i.withdrawn)
    .forEach((i) => {
      const cc = (d.cits || {})[i.id] || {};
      citationCheckFields(t, cc).forEach((f) => add(citSelector(i.id, f), "Item " + i.no + " · " + f));
    });
}

function recordedOutcomeResult(cur, outcome, r) {
  return {
    oc: outcome,
    on: cur.on || r.date,
    manualDate: !!cur.manualDate,
    due: outcome === "corrected" ? "" : cur.due || "",
    note: cur.note || "",
    cite: outcome === "corrected" ? false : !!cur.cite,
  };
}

function walkSourceItem(r, id) {
  const src = r && doc(r.sourceDocId);
  return src && src.caseId === r.caseId && src.items.find((x) => x.id === id);
}

const narrativeFirstDate = (k, first) => (first && k.date) || k.date || (first || {}).created;

const narrativeSourceLabel = (src) => (DOC_TYPES.find((t) => t.id === (src || {}).type) || {}).label || "notice";

const narrativeFinding = (oc) => (OUTCOMES.find((o) => o.id === oc) || {}).found || "the violation uncorrected";

export {
  FOLLOWUP_TYPES,
  attachIdentityCheckTargets,
  attachCitationCheckTargets,
  recordedOutcomeResult,
  walkSourceItem,
  narrativeFirstDate,
  narrativeSourceLabel,
  narrativeFinding,
};
