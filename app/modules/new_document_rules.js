/* New-document rules and chooser pieces that read no services or editor state: outstanding numbers, dated-extension checks, scoped readiness facts, status choices and the scoped chooser markup. */
import { citationOnlyItem } from "./citation_disposition.js";
import { allItemExtension, DATED_EXTENSIONS, ALL_ITEM_EXTENSIONS, simplifiedBestInterest, supplemental, simpleVacancy } from "./document_rules.js";
import { insp, reinsp, isReferredCase, reinspFor } from "./writer_queries.js";
import { NUISANCES, e } from "./special_document_body.js";
import { clone } from "./record_values.js";
import { html as screen, raw } from "./screen_html.js";

const outstandingNumbers = (d) => (d.items || []).filter((i) => !i.done && !i.withdrawn && !citationOnlyItem(i)).map((i) => String(i.no));

/* The affected list is derived for authoring 16, so the stored record and helper checks still name the items. */
const syncAffected = (d) => {
  if (allItemExtension(d)) (d.special ||= {}).affected = outstandingNumbers(d);
};

const requireDated = (type, s, version = DATED_EXTENSIONS) => {
  // Authoring 13-15 Vacancy is always dated; authoring 16 has no repair-deadline model, so a cached one is dropped.
  if (type === "vacancyExtension") {
    if (version < ALL_ITEM_EXTENSIONS) s.deadlineMode = "dated";
    else delete s.deadlineMode;
  }
  return s;
};

/* R26 scoped actions. Supplemental letters never replace continuing item state. */
const REFERRED_MESSAGE = "This case is with the City Attorney. Only an Update for Case Referral or a Compliance Letter can be written.";

function specialVacancyScope({ add, s, need }) {
  add(s.scope === "building" || s.scope === "unit", "Choose building or apartment / unit scope.", "scope");
  if (s.scope === "unit") need("unit", "the apartment / unit identifier");
}

function securingReadiness({ need, s }) {
  need("securingConditions", "the reviewed securing / animal / material conditions");
  if (s.boarding) need("boardingRef", "the prior written boarding approval");
}

function externalReleaseReadiness({ need, add, s }) {
  need("releaseInspectionRef", "the verified external reinspection record reference");
  add(!!insp(s.releaseInspectorId).name, "Select the inspector who performed the release reinspection.", "releaseInspectorId");
}

function legacyBestInterestReadiness({ need, add, s, selected, d }) {
  need("noticeRef", "the prior Official Notice reference");
  need("reason", "the reasons for additional time");
  need("intentions", "the owner’s intended corrective work");
  need("supervisor", "the supervisory reviewer");
  add(["administrative", "supervisory"].includes(s.stage), "Record the actual internal review stage.", "stage");
  if (s.stage === "supervisory")
    add(
      selected(d, s).every((i) => s.originalDues?.[i.no] && s.originalDues[i.no] < d.mailed),
      "Supervisory prosecution-review language requires passed compliance dates.",
      "stage",
    );
}

function selectedItemSafetyReadiness({ add, selected, d, s, text }) {
  add(selected(d, s).length > 0, "Select at least one outstanding affected item.", "affected");
  add(
    s.noSafety === true && (simplifiedBestInterest(d) || text(s.safetyBasis)),
    simplifiedBestInterest(d)
      ? "Confirm affected items exclude safety, security and urgent obligations."
      : "Confirm the reviewed factual basis excluding safety, security and urgent obligations.",
    simplifiedBestInterest(d) ? "noSafety" : "safetyBasis",
  );
}

// The version a family uses on its first visit: the R61 defaults on the dated model; older drafts keep theirs.
function firstVisitAuthoringVersion(d) {
  if (d.authoringVersion >= ALL_ITEM_EXTENSIONS) return ALL_ITEM_EXTENSIONS;
  if (d.authoringVersion >= DATED_EXTENSIONS) return d.type === "bestInterestExtension" ? 15 : DATED_EXTENSIONS;
  return d.authoringVersion;
}

function specialFieldEffects({ restoreDues, specialBody, d, s, k }) {
  if (d.correction && (allItemExtension(d) || (k === "reason" && simplifiedBestInterest(d)))) d.correction.body = specialBody(d);
  if (k === "deadlineMode") restoreDues(d);
  if (k === "variant") s.authority = NUISANCES.find((v) => v[0] === s.variant)?.[2] || "";
}

// The recorded visit keeps the draft's details for this family, so choosing it again restores them.
function rememberVisitActionDetails(d, s) {
  if (!d.fromReinspId) return;
  const visit = reinsp(d.fromReinspId);
  if (visit) {
    visit.actionDetails = visit.actionDetails || {};
    visit.actionDetails[d.type] = clone(s);
  }
}

const STRUCTURAL_SPECIAL_FIELDS = ["scope", "variant", "mode", "posting", "boarding", "stage", "expiryMode", "deadlineMode", "releaseVisitId"];

/* Eligibility of a recorded inspection for a scoped action, and the lifecycle checks built on it. */
/* Documents that give more time or update the item list; Reinspection Notice is offered only from its imported status. */
const TIME_CHOICES = [
  ["extension", "Extension", "time", "Allow more time for outstanding violations."],
  ["reinspectionNotice", "Reinspection Notice", "time", "Update the item list after a reinspection; every due date stays as assigned."],
  ["bestInterestExtension", "Best Interest Extension", "time", "Record a reviewed supervisory extension."],
  ["vacancyExtension", "Vacancy Extension", "time", "Grant time subject to verified vacancy and conditions."],
];

// R62: on a referred case only Update for Case Referral and Compliance Letter are offered.
function referredOnly(referred, list) {
  return referred ? list.filter((c) => ["referralUpdate", "compliance"].includes(c[0])) : list;
}

function allowedByStatus(r) {
  return r.importRule ? r.importRule.choose || [r.importRule.doc] : null;
}

/* Click actions in priority order: the first whose attribute is present on the element handles it. */
const CLICK_TARGETS =
  "[data-create-action],[data-another-action],[data-case-action],[data-save-service],[data-create-case-action],[data-initial-notice],[data-adopt-best-interest]";

const groups = [
  ["time", "Give more time"],
  ["enforcement", "Take enforcement action"],
  ["occupancy", "Restrict occupancy"],
  ["compliance", "Confirm compliance"],
];

function scopedChoices(nd, r) {
  const referred = isReferredCase(r.caseId);
  return referredOnly(referred, [
    ...TIME_CHOICES,
    ["citation", "Citation", "enforcement", "Create court citations for selected charge items."],
    [
      referred ? "referralUpdate" : "referral",
      referred ? "Update for Case Referral" : "Referral for Prosecution",
      "enforcement",
      "Prepare or update the City Attorney referral.",
    ],
    ["summaryAbatement", "Summary Abatement", "enforcement", "Order immediate nuisance abatement with reviewed authority."],
    ["nonSummaryAbatement", "Non-Summary Abatement", "enforcement", "Order nuisance abatement with a compliance date and Circuit Court remedy."],
    ["noOccupancy", "No Occupancy", "occupancy", "Restrict human habitation or document an approved release."],
    ["compliance", "Compliance Letter", "compliance", "Confirm correction of all active violation items."],
  ]);
}

function scopedChoiceRadio(c, picked) {
  return screen`<label class="r26-choice"><input type="radio" name="action-type" data-action-type="${String(c[0])}" ${raw(picked === c[0] ? "checked" : "")}><span><strong>${raw(e(c[1]))}</strong><small>${raw(e(c[3]))}</small></span></label>`;
}

const scopedReadyText = (faults) => (faults.length ? e(faults[0]) : "Ready to create a draft. Review document details before issuance.");

const scopedStatusPick = (allowed, r) => (allowed.includes(r.followupIntent) ? r.followupIntent : allowed.length === 1 ? allowed[0] : "");

function scopedKindHTML(options, picked, kind) {
  const items = options.filter((c) => (supplemental({ type: c[0] }) ? "supplemental" : "primary") === kind);
  return items.length
    ? screen`<h3 class="ri-action-heading">${raw(kind === "primary" ? "Primary follow-up" : "Additional scoped documents")}</h3>${raw(
        items.map((c) => scopedChoiceRadio(c, picked)).join(""),
      )}`
    : "";
}

function scopedGroupDocumentsHTML(options, picked) {
  return screen`<fieldset><legend>Available documents</legend>${raw(["primary", "supplemental"].map((kind) => scopedKindHTML(options, picked, kind)).join(""))}${raw(
    !options.length
      ? screen`<p>No documents in this group are available for these results. Review the reasons below or choose another group.</p>`
      : "",
  )}</fieldset>`;
}

// R62: like a normal Extension, Best Interest takes each uncorrected item's Next due date from the
// worksheet; a Vacancy Extension prints no due date for uncorrected items.
function scopedSpecialDue(r, type, open, i) {
  if (!open(i)) return i.due;
  return type === "bestInterestExtension" ? (r.results[i.id] || {}).due || "" : "";
}

function scopedSpecialNote(res, r) {
  const note = res.oc !== "corrected" && String(res.note || "").trim() ? String(res.note).trim() : "";
  return { note, noteOn: note ? res.on || r.date : "" };
}

function serviceLatestHTML(latest, date) {
  return latest
    ? screen`<p><strong>Latest recorded evidence:</strong> ${raw(e(latest.method))} on ${String(date(latest.date))} — ${raw(e(latest.reference))}${raw(latest.courtRestriction ? " · Court restriction: " + e(latest.courtReference) : "")}</p>`
    : "<p>No completed service / publication recorded.</p>";
}

function serviceMethodHTML(form) {
  return screen`<label class="f"><span>Actual method</span><select data-service-field="method"><option value="">Choose…</option><option value="service" ${raw(form.method === "service" ? "selected" : "")}>Service</option><option value="publication" ${raw(form.method === "publication" ? "selected" : "")}>Publication</option></select></label>`;
}

const familyVersion = (type) => (["bestInterestExtension", "vacancyExtension"].includes(type) ? ALL_ITEM_EXTENSIONS : DATED_EXTENSIONS);

// The latest recorded visit to the current source, the factual basis of a case-level action.
function latestFactualVisit(cid, src) {
  return reinspFor(cid)
    .filter((r) => !r.draft && r.sourceDocId === src.id)
    .sort((a, b) => b.date.localeCompare(a.date) || String(b.recordedAt || "").localeCompare(String(a.recordedAt || "")))[0];
}

// A special document's due dates restored from its extension choices (or source deadlines).
function newDocRestoreDues(d) {
  syncAffected(d);
  const s = d.special || {},
    dated = d.type === "bestInterestExtension" || (d.type === "vacancyExtension" && s.deadlineMode === "dated");
  if (simpleVacancy(d)) {
    // Uncorrected items print no due date; their source deadlines stay in originalDues.
    d.items.forEach((i) => (i.due = !i.done && !i.withdrawn && !citationOnlyItem(i) ? "" : (s.originalDues?.[i.no] ?? i.due)));
    return;
  }
  d.items.forEach((i) => {
    i.due = dated && (s.affected || []).includes(String(i.no)) && s.extendedDues?.[i.no] ? s.extendedDues[i.no] : (s.originalDues?.[i.no] ?? i.due);
  });
}

// Keep a follow-up's special details on its reinspection worksheet.
function newDocCacheDetails(d) {
  const r = reinsp(d.fromReinspId);
  if (r) {
    r.actionDetails = r.actionDetails || {};
    r.actionDetails[d.type] = clone(d.special || {});
  }
}

export {
  syncAffected,
  requireDated,
  REFERRED_MESSAGE,
  specialVacancyScope,
  securingReadiness,
  externalReleaseReadiness,
  legacyBestInterestReadiness,
  selectedItemSafetyReadiness,
  firstVisitAuthoringVersion,
  specialFieldEffects,
  rememberVisitActionDetails,
  STRUCTURAL_SPECIAL_FIELDS,
  allowedByStatus,
  CLICK_TARGETS,
  groups,
  scopedChoices,
  scopedChoiceRadio,
  scopedReadyText,
  scopedStatusPick,
  scopedGroupDocumentsHTML,
  scopedSpecialDue,
  scopedSpecialNote,
  serviceLatestHTML,
  serviceMethodHTML,
  familyVersion,
  latestFactualVisit,
  newDocRestoreDues,
  newDocCacheDetails,
};
