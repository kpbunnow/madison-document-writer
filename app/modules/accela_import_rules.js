/* Accela inspection import rules and review presentation that read no services or editor state: candidate warnings, inspection dates, referral and initial readiness, snow import facts, the SQL report checks and the review panel pieces. */
import { accStatusEligible, accStr, SQL_COLUMNS, ACC_COLS, ACC_LABEL, accelaTable } from "./accela_report.js";
import { cleanOwnerAddress } from "./mailing_rules.js";
import { recordDay } from "../assets/shared.js";
import { validISO, parseTime, nowISO } from "./calendar.js";
import { inspAt, sameInspection, inspectionIdentity } from "./inspection_facts.js";
import { docsFor, eventsFor, isReferredCase, insp, draftDocFor, draftReinspFor } from "./writer_queries.js";
import { REFERRED_ONLY } from "./document_types.js";
import { clearProhibitedCitations } from "./document_rules.js";
import { clone } from "./record_values.js";
import { importsState as imports } from "./imports_state.js";
import { authFetch } from "./helper_transport.js";
import { html, raw } from "./screen_html.js";
import { esc } from "./presentation_format.js";

/* A live lookup result: the City SSRS case report ("ssrs"), or the direct SQL lookup of releases before it ("sql"),
   which a review saved on this device may still hold. */
const liveSource = (source) => source?.kind === "ssrs" || source?.kind === "sql";

/* Lazy dependencies preserve the complete import workflow without starting Writer. */
function importedCaseFields({ c, accParcel, p }) {
  const r = c.raw,
    par = accParcel(r.parcel),
    cut = r.address.indexOf(",");
  const hist = r.historic && !/^no$/i.test(r.historic),
    lm = r.landmark && !/^no$/i.test(r.landmark) ? r.landmark : "";
  p.f = {
    address: (cut < 0 ? r.address : r.address.slice(0, cut)).trim().toUpperCase(),
    siteCity:
      cut < 0
        ? ""
        : r.address
            .slice(cut + 1)
            .trim()
            .toUpperCase(),
    parcel: par.v,
    historic: !!hist,
    historicDistrict: hist ? r.historic : "",
    landmark: lm,
    description: r.description,
    owner: r.owner,
    // The report can repeat a mailing line (often the street line of a three- or four-line address); it is kept once.
    ownerAddr: cleanOwnerAddress(r.ownerAddr.split("\n")),
  };
  return par;
}

function missingImportCandidate({ p, eligible, visible, hiddenRowsMessage, accStatusEligible }) {
  p.blockers.push(
    eligible.length
      ? "Choose the inspection result you are documenting."
      : !visible.length
        ? hiddenRowsMessage(null, p.usedHidden)
        : "No eligible inspection result is available: " +
          [
            ...new Set(
              visible.map(
                (x) =>
                  x.why || (accStatusEligible(x.status, x.type) ? "Missing required inspection fields" : "status " + (x.status || "not supplied")),
              ),
            ),
          ].join("; ") +
          ". Correct the source in Accela and retrieve it again.",
  );
}

function selectedImportWarnings({ row, p }) {
  if (!row.selectable) p.blockers.push("That inspection cannot be written from — " + row.why);
  else if (row.rule?.error) p.blockers.push(row.rule.error + ". Set the specific result in Accela and retrieve it again.");
  if (row.date && row.date > recordDay(today)) p.blockers.push("The selected inspection date is in the future.");
  if (!row.inspectorId)
    p.blockers.push(
      row.inspectorName
        ? 'Inspector "' + row.inspectorName + '" is not on the roster — nothing can be signed in that name'
        : "The report names no inspector for that inspection",
    );
  row.warn.forEach((w) => p.warnings.push(w));
}

function importCandidateWarnings({ row, p, eligible, visible, hiddenRowsMessage, accStatusEligible }) {
  if (!row) {
    missingImportCandidate({ p, eligible, visible, hiddenRowsMessage, accStatusEligible });
  } else {
    selectedImportWarnings({ row, p });
  }
}

function snowInspectionDate({ p, k, row }) {
  p.date = k?.date || row.date;
  p.time = k?.time || row.time;
}

function issuedInspectionDate({ p, k }) {
  p.date = k.date;
  p.time = k.time || "";
  if (p.initial && (p.initial.date !== k.date || p.initial.time !== (k.time || "")))
    p.warnings.push(
      "The issued case keeps its initial inspection date/time. Correct a recording error through document correction so reporting retains its audit trail.",
    );
}

function initialInspectionDate({ p }) {
  p.date = p.initial.date;
  p.time = p.initial.time;
}

function manualInspectionDate({ p, acc }) {
  p.needDate = true;
  p.date = validISO(acc.manualDate) ? acc.manualDate : "";
  p.time = parseTime(acc.manualTime || "") || "";
  if (!p.date) p.blockers.push("The report has no Initial Inspection row — enter the initial inspection date below");
}

function issuedInspectionChronology({ row, p, INITIAL_EXISTS, src }) {
  if (row.typeKey === "initial") p.blockers.push(INITIAL_EXISTS);
  const at = inspAt(src);
  if (row.date < at.date || (row.date === at.date && row.time && at.time && row.time < at.time))
    p.blockers.push("Select a reinspection on or after the latest issued document’s inspection.");
}

/* A case with no document, draft or recorded event is only its saved details, for example after the notice draft of a
   new import was discarded. Importing its Initial Inspection starts the notice again instead of being refused. */
const strandedCase = (k) => !docsFor(k.id).length && !eventsFor(k.id).length;

function importReferralRules({ k, row, p }) {
  const referred = isReferredCase(k.id);
  if (row.rule.firstReferral && referred) p.blockers.push("This case is already with the City Attorney. Use a CA Reinspection.");
  // R62: a referred case allows only an Update for Case Referral or a Compliance Letter.
  else if (referred && !(row.rule.choose || [row.rule.doc]).some((t) => REFERRED_ONLY.includes(t)))
    p.blockers.push(
      "This case is with the City Attorney. Only an Update for Case Referral or a Compliance Letter can be written; the Accela status " +
        row.rule.status +
        " calls for " +
        row.rule.label +
        ".",
    );
  if (row.rule.needsReferral && !referred)
    p.blockers.push("This case has not been referred to the City Attorney. Use a Reinspection with status CA Referral for the first referral.");
}

function importReferralReadiness({ k, p, row }) {
  if (k && !p.refresh && row?.rule && !row.rule.error) {
    importReferralRules({ k, row, p });
  }
}

function importInitialReadiness({ k, p, row, INITIAL_EXISTS }) {
  if (k && !p.refresh && row?.typeKey === "initial" && !strandedCase(k) && !p.blockers.includes(INITIAL_EXISTS)) p.blockers.push(INITIAL_EXISTS);
}

function snowImportStatus({ row, p }) {
  if (row?.rule && !row.rule.error && !row.rule.cite)
    p.blockers.push("Snow removal inspections are imported with status Citation (" + row.type + " status " + row.status + " has no snow rule).");
}

function snowImportDate({ row, p, k }) {
  if (row) {
    p.date = k?.date || row.date;
    p.time = k?.time || row.time;
  }
}

function importInspectorDifference({ row, k, p }) {
  if (row && row.inspectorId && row.inspectorId !== k.inspectorId)
    p.diff.push({ l: "Case inspector", was: insp(k.inspectorId).name || "", now: insp(row.inspectorId).name || "" });
}

function newImportPlan(acc) {
  return { blockers: [], warnings: [], diff: [], notes: (acc && acc.notes) || [] };
}

/* R62: the rows offered for import. A row already used on the case is hidden, except the R53 refresh of an
 unissued draft or worksheet's own inspection, which updates that work instead of creating new work. */
function refreshImportPending(k, row) {
  const pending = k && row ? (row.typeKey === "initial" ? draftDocFor(k.id) : draftReinspFor(k.id)) : null;
  return pending?.draft &&
    !pending.correction &&
    !pending.pendingAmendment &&
    pending.importInspection &&
    sameInspection(pending.importInspection, inspectionIdentity(row))
    ? pending
    : null;
}

const INITIAL_EXISTS = "An Initial Inspection result can only start a new case, and this case already exists.";

const NO_CASE = "No case exists for this inspection. Import its Initial Inspection first.";

/* R53: record the Accela status rule on a draft or worksheet. Initial No Occupancy and Abatement statuses use the
 established initial-action document; reinspection worksheets show the status card instead of Choose next action. */
function applyImportRule(target, rule) {
  target.importRule = rule;
  clearProhibitedCitations(target);
  if (target.results) {
    target.followupIntent = rule.choose ? "" : rule.doc;
    return;
  }
  if (rule.doc !== "notice") {
    target.selectionCache = target.selectionCache || {};
    target.special = clone(target.selectionCache[rule.doc] || {});
    target.type = rule.doc;
    target.initialAction = true;
  } else if (target.initialAction) {
    target.type = "notice";
    target.initialAction = false;
  }
}

function cancelCaseLookup() {
  ++imports.LOOKUP_SERIAL;
  if (imports.LOOKUP_CONTROLLER) imports.LOOKUP_CONTROLLER.abort();
  imports.LOOKUP_CONTROLLER = null;
  imports.LOOKUP_BUSY = false;
}

// Every returned row is this case, and a landmark or historic designation names what it is.
function checkSqlRow(row, number) {
  if (!row || accStr(row.CaseNumber).toUpperCase() !== number) throw new Error("The database returned a different case. Nothing was imported.");
  if (/^yes$/i.test(accStr(row.IndividualLandmark)) && !accStr(row.Landmark))
    throw new Error(
      "The database marks this property as an individual landmark but supplies no landmark name. Correct the source record before importing.",
    );
  if (/^yes$/i.test(accStr(row.HistoricDistrict)) && !accStr(row.HistoricDistrictName))
    throw new Error("The database marks this property as historic but supplies no district name. Correct the source record before importing.");
}

function sqlCell(k, number, row) {
  if (k === "number") return number;
  if (k === "detail" || k === "zoning") return "";
  if (k === "date" && /T00:00:00$/.test(row.InspectionDate || "")) return row.InspectionDate.slice(0, 10);
  return row[SQL_COLUMNS[k]] ?? "";
}

const sqlResponseInvalid = (result, number) =>
  !result || !Array.isArray(result.rows) || result.rows.length > 1000 || result.caseNumber !== number || !liveSource(result.source);

function sqlReport(result, number) {
  if (sqlResponseInvalid(result, number)) throw new Error("Unexpected case response. Nothing was imported.");
  if (!result.rows.length) throw new Error("No case was found for " + number + ". Check the complete case number and try again.");
  const keys = Object.keys(ACC_COLS);
  const grid = [keys.map((k) => ACC_LABEL(k))];
  const warnings = [];
  result.rows.forEach((row) => {
    checkSqlRow(row, number);
    grid.push(keys.map((k) => sqlCell(k, number, row)));
  });
  const table = accelaTable(grid);
  if (table.errors.length) throw new Error(table.errors.join(" "));
  if (table.cases.length !== 1) throw new Error("More than one case was returned. Nothing was imported.");
  const c = table.cases[0],
    eligible = c.rows.filter((r) => r.selectable && accStatusEligible(r.status, r.type));
  // No arbitrary choice when several completed inspections are available.
  const sel = eligible.length === 1 ? eligible[0].i : null;
  if (eligible.length > 1) warnings.push("Several completed inspections are available. Select the inspection you are documenting.");
  return {
    fileName: "Case lookup · " + number,
    source: clone(result.source),
    errors: [],
    notes: table.notes.concat(warnings),
    cases: table.cases,
    caseIx: 0,
    sel,
    manualDate: "",
    manualTime: "",
  };
}

async function requestCase(number, controller) {
  const response = await authFetch("/case-lookup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ caseNumber: number }),
    signal: controller.signal,
  });
  return { response, result: await response.json() };
}

function lookupFailureMessage(error) {
  return error.name === "AbortError"
    ? "The lookup timed out. Your work is kept; retry when the network is available."
    : error.message || "The lookup failed. Your work is kept.";
}

/* Acceptance phases. Each takes the owner's `services` and runs in the order the single acceptance used to. */
function importedCaseValues(p, acc) {
  const c = p.c,
    row = p.row,
    f = p.f;
  return {
    siteCity: f.siteCity,
    parcel: f.parcel,
    description: f.description,
    owner: f.owner,
    ownerAddr: f.ownerAddr.slice(),
    historic: f.historic,
    historicDistrict: f.historicDistrict,
    landmark: f.landmark,
    date: p.date,
    time: p.time,
    inspectorId: row.inspectorId,
    accela: {
      pulled: nowISO(),
      file: acc.fileName || "",
      ...(acc.source ? { source: clone(acc.source) } : {}),
      inspections: c.rows.map((x) => ({ type: x.type, date: x.date, time: x.time, status: x.status, inspector: x.inspectorName })),
    },
  };
}

/* Import review panel builders. Each takes what it renders from; services are read only for dates and drafts. */
const CANCEL_IMPORT = '<button class="btn" id="acc-cancel">Clear import</button>';

function importErrorPanel(acc) {
  return html`<section class="card acc"><div class="card-h"><h2>Import review</h2></div><div class="card-b">${raw(acc.errors.map((e) => `<p class="banner alert">${esc(e)}</p>`).join(""))}${raw(CANCEL_IMPORT)}</div></section>`;
}

function reportCasePicker(acc) {
  return acc.cases.length > 1
    ? html`<div class="f"><span>Choose a case from this report</span><div class="chipbar">${raw(
        "".concat(
          acc.cases
            .map(
              (x, ix) =>
                '<button class="cchip" data-acccase="' +
                `${ix}` +
                '" aria-pressed="' +
                `${ix === (acc.caseIx || 0)}` +
                '" ' +
                `${imports.LOOKUP_BUSY ? "disabled" : ""}` +
                ">" +
                `${esc(x.number)}` +
                "</button>",
            )
            .join(""),
        ),
      )}</div></div>`
    : "";
}

const BLOCKERS_ID = "acc-blockers";

function existingCaseContinuity(p, k, unfinished) {
  return k
    ? html`<div class="import-continuity"><h3>Continue existing case</h3><p>${raw("".concat(unfinished ? "Keep working on the saved draft or worksheet." : "Open the current case and its document history."))} This does not import these inspection details.</p><button class="btn ${raw(unfinished ? "btn-primary" : "")}" data-import-workspace="${k.id}">Continue existing case</button></div><h3>Inspection to import</h3><p class="hint">Use an unused completed inspection to start ${raw(p.next === "snow" ? "a snow citation" : "a reinspection worksheet")}. Existing issued documents stay unchanged.</p>`
    : "";
}

function manualDateFields(p, acc) {
  return p.needDate
    ? html`<div class="grid g2"><label class="f"><span>Initial inspection date</span><input type="date" id="acc-date" value="${acc.manualDate || ""}"></label><label class="f"><span>Initial inspection time</span><input type="time" id="acc-time" value="${acc.manualTime || ""}"></label></div>`
    : "";
}

function blockerBanner(visibleBlockers) {
  return visibleBlockers.length
    ? '<div class="banner alert" id="' +
        BLOCKERS_ID +
        '"><div><strong>' +
        `${esc(visibleBlockers[0])}` +
        "</strong>" +
        "".concat(
          visibleBlockers.length > 1
            ? `<ul>${visibleBlockers
                .slice(1)
                .map((b) => `<li>${esc(b)}</li>`)
                .join("")}</ul>`
            : "",
        ) +
        "</div></div>"
    : "";
}

function caseChangeDetails(k, p) {
  return k && p.diff.length
    ? '<details class="import-changes"><summary>Case detail changes (' +
        `${p.diff.length}` +
        ")</summary><dl>" +
        "".concat(
          p.diff
            .map(
              (x) =>
                "<dt>" +
                `${esc(x.l)}` +
                "</dt><dd><span>On file: " +
                `${esc(x.was || "Not supplied")}` +
                "</span><strong>After import: " +
                `${esc(x.now || "Not supplied")}` +
                "</strong></dd>",
            )
            .join(""),
        ) +
        "</dl></details>"
    : "";
}

function continuationOnly(p, acc) {
  return !!p.existing && p.usedHidden > 0 && !p.candidates.length && !acc.shareError;
}

function continuationPanel(acc, p, unfinished) {
  const c = p.c,
    k = p.existing;
  return html`<section class="card acc import-review" data-continuation-only><div class="card-h"><div><h2>${c.number}</h2><p>${k.address}</p></div><span class="pill">Existing case</span></div><div class="card-b">${raw(reportCasePicker(acc))}<h3>Continue existing case</h3><p>There are no unused inspections to import. ${unfinished ? "Continue your saved draft or worksheet." : "Open this case to review its documents."}</p>${raw(p.warnings.map((w) => html`<p class="banner warn">${w}</p>`).join(""))}<button class="btn btn-primary" data-import-workspace="${k.id}">Continue existing case</button>${raw(CANCEL_IMPORT)}</div></section>`;
}

const importStartLabel = (k, p) => (k ? "Import inspection" : p.next === "snow" ? "Start snow citation" : "Start Official Notice");

const importReviewAddress = (k, p) => k?.address || p.f.address;

const shareRecheckButton = (acc) => (acc.shareError ? '<button class="btn" id="lookup-recheck">Check shared record and retry</button>' : "");

const importGoDisabled = (p) => (p.blockers.length || imports.LOOKUP_BUSY ? "disabled" : "");

const importBlockersLink = (visibleBlockers) => (visibleBlockers.length ? ' aria-describedby="' + BLOCKERS_ID + '"' : "");

/* The import window: opened by selecting an open case or by Find Case Inspections, it shows the lookup while it runs,
   its failure, or the available inspections with the import confirmation. Exit cancels a running lookup, clears the
   retrieved case and returns to the open cases and the case-number entry. */
const SINGLE_INSPECTION = '<p class="hint">One inspection is available. Review it and confirm the import.</p>';

const SAVE_WORK = '<button class="btn" id="btn-savework">Save draft &amp; return to Workspace</button>';

// The shared files with this case number; more than one is a duplicate record the administrator must resolve.
function sharedCaseHits(listing, number) {
  if (!Array.isArray(listing.files)) throw new Error("The shared case list could not be checked. Retry when the shared folder is available.");
  const tail = (" - " + number + ".json").toLowerCase();
  const hits = listing.files.filter((f) => typeof f.name === "string" && f.name.toLowerCase().endsWith(tail));
  if (hits.length > 1)
    throw new Error("More than one shared file has this case number. Ask the record administrator to resolve the duplicate files.");
  return hits;
}

export {
  liveSource,
  importedCaseFields,
  importCandidateWarnings,
  snowInspectionDate,
  issuedInspectionDate,
  initialInspectionDate,
  manualInspectionDate,
  issuedInspectionChronology,
  strandedCase,
  importReferralReadiness,
  importInitialReadiness,
  snowImportStatus,
  snowImportDate,
  importInspectorDifference,
  newImportPlan,
  refreshImportPending,
  INITIAL_EXISTS,
  NO_CASE,
  applyImportRule,
  cancelCaseLookup,
  sqlReport,
  requestCase,
  lookupFailureMessage,
  importedCaseValues,
  CANCEL_IMPORT,
  importErrorPanel,
  reportCasePicker,
  BLOCKERS_ID,
  existingCaseContinuity,
  manualDateFields,
  blockerBanner,
  caseChangeDetails,
  continuationOnly,
  continuationPanel,
  importStartLabel,
  importReviewAddress,
  shareRecheckButton,
  importGoDisabled,
  importBlockersLink,
  SINGLE_INSPECTION,
  SAVE_WORK,
  sharedCaseHits,
};
