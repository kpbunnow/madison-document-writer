import { workspaceState as workspace } from "./workspace_state.js";
import { editorState as editor } from "./editor_state.js";
import { importsState as imports } from "./imports_state.js";
import { inspectionIdentity, inspectionUsed } from "./inspection_facts.js";
import { draftDocFor, draftReinspFor, originalNotice, docsFor, doc, kase, reinspFor, eventsFor } from "./writer_queries.js";
import { clone, stableJSON, caseDetails } from "./record_values.js";
import { summaryName } from "./case_file_rules.js";
import { validISO } from "./calendar.js";
import { esc } from "./presentation_format.js";
import { cleanOwnerAddress } from "./mailing_rules.js";
import {
  ACC_COLS,
  ACC_REQUIRED,
  ACC_LABEL,
  inspectionKind,
  statusRule,
  hiddenImportRow,
  accStatusEligible,
  ACC_CASEFIELDS,
  accStr,
  accNorm,
  accHM,
  accTime,
  accInspector,
  SQL_COLUMNS,
  accSerial,
  accWhen,
  accParcel,
  hiddenRowsMessage,
  accelaTable,
} from "./accela_report.js";
import { validCaseNumber } from "../assets/shared.js";
import { html, raw } from "./screen_html.js";
import {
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
} from "./accela_import_rules.js";

function importedSourceWarnings({ c, p, ACC_LABEL, par, services }) {
  c.conflicts.forEach((x) =>
    p.blockers.push("The report gives two different values for " + ACC_LABEL(x.f) + ' on this case: "' + x.a + '" and "' + x.b + '"'),
  );
  if (!p.f.address) p.blockers.push("The report has no site address for this case");
  if (!/^CB\d{4}-\d{3}-\d{5}$/.test(c.number)) p.warnings.push("Case number " + c.number + " does not follow the usual CB2026-000-00000 pattern");
  if (par.warn) p.warnings.push(par.warn);
  const inits = c.rows.filter((x) => x.typeKey === "initial" && x.date);
  p.initial = inits[0] || null;
  if (inits.length > 1)
    p.warnings.push("The report lists " + inits.length + " initial inspections — the earliest, " + services.fmtDate(inits[0].date) + ", is used");
}

function selectImportCandidate({ importCandidates, c, k, accStatusEligible, p, acc }) {
  const visible = importCandidates(c, k),
    eligible = visible.filter((x) => x.selectable && accStatusEligible(x.status, x.type));
  p.candidates = visible;
  p.usedHidden = c.rows.length - visible.length;
  const current = eligible.some((x) => x.i === acc.sel) ? acc.sel : eligible.length === 1 ? eligible[0].i : null;
  if (current !== (acc.sel ?? null)) {
    acc.sel = current;
    imports.ACC_SELECTION_SERIAL++;
  }
  const row = eligible.find((x) => x.i === acc.sel) || null;
  p.row = row;
  return { visible, eligible, row };
}

function retainedInspectionDate({ p, k, services }) {
  p.date = k.date;
  p.time = k.time || "";
  p.warnings.push("The report has no Initial Inspection row — the case keeps its initial inspection of " + services.fmtDate(k.date));
}

const importDateRules = [
  { id: "snowInspectionDate", applies: ({ snowCase, row }) => snowCase && row, apply: (context) => snowInspectionDate(context) },
  { id: "issuedInspectionDate", applies: ({ k }) => k && originalNotice(k.id), apply: (context) => issuedInspectionDate(context) },
  { id: "initialInspectionDate", applies: ({ p }) => p.initial, apply: (context) => initialInspectionDate(context) },
  { id: "retainedInspectionDate", applies: ({ k }) => k && validISO(k.date), apply: (context) => retainedInspectionDate(context) },
  { id: "manualInspectionDate", applies: () => true, apply: (context) => manualInspectionDate(context) },
];

function selectImportDate({ p, k, row, snowCase, acc, services }) {
  for (const rule of importDateRules) {
    if (rule.applies({ p, k, row, snowCase, acc, services })) {
      rule.apply({ p, k, row, snowCase, acc, services });
      return;
    }
  }
}

function existingImportWork({ k, services, p, src, row, INITIAL_EXISTS }) {
  // A used inspection is never a candidate (importCandidates), so it cannot be the selected row here.
  const unfinished = draftDocFor(k.id) || draftReinspFor(k.id) || services.unissuedVisitFor(k.id);
  if (unfinished) p.blockers.push("This case has unfinished work. Choose Continue existing case before importing another inspection.");
  else if (strandedCase(k)) {
    if (row && row.typeKey !== "initial") p.blockers.push("This case has no notice yet. Import its Initial Inspection result to start the notice.");
  } else if (!src) p.blockers.push("This case already exists. Choose Continue existing case to finish and issue its Official Notice first.");
  else if (services.caseState(k).closed)
    p.blockers.push("This case is completed. Choose Continue existing case; new observations require a new case.");
  else if (row) {
    issuedInspectionChronology({ row, p, INITIAL_EXISTS, src });
  }
}

function importWorkReadiness({ k, p, services, src, row, INITIAL_EXISTS, NO_CASE }) {
  if (k && !p.refresh) {
    existingImportWork({ k, services, p, src, row, INITIAL_EXISTS });
  } else if (row && row.typeKey !== "initial") p.blockers.push(NO_CASE);
}

function snowImportOrigin({ k, src, services, p }) {
  if (k && src && !services.snow.is(src)) p.blockers.push("Snow removal cases cite only MGO 10.28. Create a separate case for other violations.");
  else
    p.blockers = p.blockers.filter(
      (t) =>
        !t.startsWith("This case is completed.") &&
        !t.startsWith("This case already exists.") &&
        !t.startsWith("The initial inspection belongs") &&
        !t.startsWith("No existing case was found."),
    );
}

function snowImportReadiness({ snowCase, p, k, src, services, row }) {
  if (snowCase) {
    p.next = "snow";
    snowImportOrigin({ k, src, services, p });
    snowImportStatus({ row, p });
    snowImportDate({ row, p, k });
  }
}

function importInspectionDifferences({ p, k, services, row }) {
  if (p.date && (k.date !== p.date || (k.time || "") !== p.time))
    p.diff.push({
      l: "Initial inspection",
      was: services.fmtDate(k.date) + " " + services.fmtTime(k.time || ""),
      now: services.fmtDate(p.date) + " " + services.fmtTime(p.time),
    });
  importInspectorDifference({ row, k, p });
}

function existingImportDifferences({ k, p, services, row, c, accNorm }) {
  if (k.address !== p.f.address)
    p.warnings.push(
      "The case is on file as " +
        k.address +
        "; the report reads " +
        p.f.address +
        ". The address on file is kept so the case keeps writing to its own case file.",
    );
  const show = (v) => (Array.isArray(v) ? v.join(" / ") : typeof v === "boolean" ? (v ? "Yes" : "No") : String(v || ""));
  const cmp = [
    ["siteCity", "City, state, ZIP"],
    ["parcel", "Parcel"],
    ["description", "Case description"],
    ["owner", "Owner"],
    ["ownerAddr", "Owner mailing address"],
    ["historic", "Historic district"],
    ["historicDistrict", "District name"],
    ["landmark", "Landmark"],
  ];
  cmp.forEach(([f, l]) => {
    // A saved case may still hold a repeated report line; that alone is not a change in the owner's address.
    const was = f === "ownerAddr" ? cleanOwnerAddress(k[f]) : k[f];
    if (show(was) !== show(p.f[f])) p.diff.push({ l: l, was: show(k[f]), now: show(p.f[f]) });
  });

  // where Accela and the record disagree
  importInspectionDifferences({ p, k, services, row });
  const live = docsFor(k.id).filter((d) => !d.draft && !d.void && !d.superseded);
  [
    ["citation", "Citation", "citation"],
    ["official notice", "Official Notice", "notice"],
  ].forEach(([s, label, ty]) => {
    const a = c.rows.filter((x) => accNorm(x.status) === s).length,
      m = live.filter((d) => d.type === ty).length;
    if (a > m) p.warnings.push("Accela shows " + a + " " + label + (a === 1 ? "" : "s") + " on this case; the case file has " + m);
  });
}

function importCaseDifferences({ k, p, services, row, c, accNorm }) {
  if (k) {
    existingImportDifferences({ k, p, services, row, c, accNorm });
  }
}

function importPlanCase(acc, p) {
  if (!acc) {
    p.blockers.push("No report loaded");
    return null;
  }
  if (acc.errors && acc.errors.length) {
    p.blockers = acc.errors.slice();
    return null;
  }
  const c = acc.cases[acc.caseIx || 0];
  if (!c) {
    p.blockers.push("Choose a case");
    return null;
  }
  return c;
}

function importCandidates(c, k) {
  if (!k) return c.rows;
  return c.rows.filter((row) => {
    if (refreshImportPending(k, row)) return true;
    return !inspectionUsed(k, row);
  });
}

function lookupCard() {
  return html`<div class="card lookup-card"><div class="card-h"><h2>Find Case Inspections</h2><span class="pill">City database</span></div><div class="card-b">\n  <p>Enter the case number to retrieve its property, owner and inspection details.</p>\n  <form id="lookup-form" class="lookup-row" aria-busy="${raw(imports.LOOKUP_BUSY)}">\n    <label class="f"><span>Case number</span><input type="text" id="lookup-number" maxlength="80" autocomplete="off" spellcheck="false" placeholder="CB2026-000-00000" value="${editor.WORK.entry["lookup-number"] || ""}" ${raw(imports.LOOKUP_BUSY ? "readonly" : "")}></label>\n    <button class="btn btn-primary" type="submit" ${raw(imports.LOOKUP_BUSY ? "disabled" : "")}>${raw(imports.LOOKUP_BUSY ? "Finding inspection…" : "Find Case Inspections")}</button>\n    ${raw(
    "".concat(
      imports.LOOKUP_BUSY
        ? '<button class="btn" type="button" id="lookup-cancel">Cancel lookup</button>'
        : !editor.state.acc
          ? '<button class="btn" type="button" id="acc-cancel">Clear search</button>'
          : "",
    ),
  )}\n  </form>\n  <p class="hint">Uses your Windows account. The available inspections open in a window: review the inspection, then confirm the import, or choose Exit to return. Your search and review can be saved for later.</p>\n  </div></div>`;
}

/* Direct lookup phases. Each takes the owner's `services` and runs in the order the single lookup used to. */
function beginLookup(services) {
  if (imports.LOOKUP_BUSY) return null;
  services.captureWork();
  const number = accStr(editor.WORK.entry["lookup-number"]).toUpperCase();
  editor.WORK.entry["lookup-number"] = number;
  if (!validCaseNumber(number)) {
    imports.LOOKUP_ERROR = "Enter a complete case number using letters, numbers and hyphens.";
    services.render();
    return null;
  }
  imports.LOOKUP_ERROR = "";
  imports.LOOKUP_BUSY = true;
  const serial = ++imports.LOOKUP_SERIAL;
  const controller = new AbortController();
  imports.LOOKUP_CONTROLLER = controller;
  const active = () => serial === imports.LOOKUP_SERIAL && editor.state.screen === "import";
  services.render();
  const timer = setTimeout(() => controller.abort(), 45000);
  return { number, serial, controller, active, timer };
}

async function endLookup(services, serial, timer) {
  clearTimeout(timer);
  if (serial !== imports.LOOKUP_SERIAL) return;
  imports.LOOKUP_BUSY = false;
  imports.LOOKUP_CONTROLLER = null;
  await services.saveDrafts();
  services.render();
}

// the address on file is kept: the case-file name is built from it
function upsertImportedCase(services, p, fields) {
  const k = p.existing;
  if (k) return Object.assign(k, fields);
  const created = { id: services.uid("k"), number: p.c.number, address: p.f.address, ...fields };
  workspace.CASES.push(created);
  return created;
}

function clearImportReview() {
  editor.state.acc = null;
  editor.WORK.acc = null;
}

function refreshImportedStatus(services, k, p, importRule) {
  clearImportReview();
  applyImportRule(p.refresh, importRule);
  workspace.DIRTY = true;
  services.saveDrafts();
  services.render();
  services.toast("Accela status refreshed: " + importRule.status + " → " + importRule.label);
  return k;
}

function startSnowCitation(services, k, row) {
  k.caseType = "snow-10.28";
  services.newDoc(k.id, "citation");
  const d = doc(editor.state.docId);
  d.inspDate = row.date;
  d.inspTime = row.time;
  d.importInspection = inspectionIdentity(row);
  services.snow.prepare(d);
  services.citationPricing.refresh(d);
  services.saveDrafts();
  services.render();
  return k;
}

function startImportedReinspection(services, k, row, importRule) {
  const open = draftReinspFor(k.id);
  if (open) {
    services.startReinspection(k.id, row);
    services.saveDrafts();
    services.render();
    services.toast("Case updated — the open worksheet of " + services.fmtDate(row.date) + " is on screen");
    return k;
  }
  services.startReinspection(k.id, row);
  const worksheet = draftReinspFor(k.id);
  if (worksheet && importRule) applyImportRule(worksheet, importRule);
  services.saveDrafts();
  services.render();
  services.toast("Reinspection of " + services.fmtDate(row.date) + " opened from the Accela report");
  return k;
}

function startImportedNotice(services, k, row, importRule) {
  const dd = draftDocFor(k.id);
  if (dd) {
    editor.state.docId = dd.id;
    editor.state.screen = "write";
    services.saveDrafts();
    services.render();
    services.toast("Case updated — its draft is on screen");
    return k;
  }
  services.newDoc(k.id, "notice");
  const created = doc(editor.state.docId);
  if (created) {
    created.importInspection = inspectionIdentity(row);
    if (importRule) applyImportRule(created, importRule);
    services.saveDrafts();
  }
  return k;
}

function acceptImportPlan(services, acc, p) {
  const row = p.row;
  const k = upsertImportedCase(services, p, importedCaseValues(p, acc));
  services.snow.imported(k, row);
  const importRule = row.rule && !row.rule.error ? clone(row.rule) : null;
  if (p.refresh && importRule) return refreshImportedStatus(services, k, p, importRule);
  clearImportReview();
  workspace.DIRTY = true;
  if (p.next === "snow") return startSnowCitation(services, k, row);
  if (p.next === "reinspect") return startImportedReinspection(services, k, row, importRule);
  if (p.next === "notice") return startImportedNotice(services, k, row, importRule);
  editor.state.screen = "cases";
  services.saveDrafts();
  services.render();
  services.toast("Case " + k.number + " updated from the Accela report");
  return k;
}

// The facts of one candidate: the inspector on the first line, then the inspection type, date and status on one line.
// Only the returned values are shown, without labels.
function inspectionSummary(services, x) {
  const when = x.date ? services.fmtDate(x.date) + (x.time ? " at " + services.fmtTime(x.time) : " · time not supplied") : "not supplied";
  const fact = (label, value) => '<span data-import-field="' + label + '"><strong>' + esc(value || "not supplied") + "</strong></span>";
  return (
    fact("Inspector", x.inspectorName) +
    '<span class="import-facts">' +
    [fact("Inspection type", x.type), fact("Date", when), fact("Status", x.status)].join(" · ") +
    "</span>"
  );
}

function inspectionChoices(services, acc, choices, visibleBlockers) {
  if (choices.length > 1)
    return html`<fieldset class="import-choices"><legend>Choose the inspection result you are documenting</legend><p class="hint">Several eligible inspection results are available; choose one to continue.</p>${raw(
      "".concat(
        choices
          .map(
            (x) =>
              '<button type="button" class="import-inspection ' +
              `${x.i === acc.sel ? "is-selected" : ""}` +
              '" data-accsel="' +
              `${x.i}` +
              '" aria-pressed="' +
              `${x.i === acc.sel}` +
              '" ' +
              `${x.i === acc.sel && visibleBlockers.length ? 'aria-describedby="' + BLOCKERS_ID + '"' : ""}` +
              " " +
              `${imports.LOOKUP_BUSY ? "disabled" : ""}` +
              ">" +
              `${inspectionSummary(services, x)}` +
              "</button>",
          )
          .join(""),
      ),
    )}</fieldset>`;
  return choices.length === 1 ? `<div class="import-selected">${inspectionSummary(services, choices[0])}</div>` : "";
}

// R62: results that cannot be used are listed, greyed and not selectable, each with its reason.
function unavailableInspections(services, unavailable) {
  return unavailable.length
    ? '<div class="import-unavailable-list"><h3>Not available for import</h3>' +
        unavailable
          .map(
            (x) =>
              '<div class="import-selected import-unavailable" aria-disabled="true">' +
              inspectionSummary(services, x) +
              '<span class="import-why">Not available: ' +
              esc(x.why || "status " + (x.status || "not supplied") + " has no document rule") +
              "</span></div>",
          )
          .join("") +
        "</div>"
    : "";
}

function importPanelHTML(services, acc, p) {
  if (acc.errors?.length) return importErrorPanel(acc);
  if (continuationOnly(p, acc)) {
    const unfinished = draftDocFor(p.existing.id) || draftReinspFor(p.existing.id) || services.unissuedVisitFor(p.existing.id);
    return continuationPanel(acc, p, unfinished);
  }
  return availableImportPanelHTML(services, acc, p);
}

const importUnfinishedWork = (services, k) => k && (draftDocFor(k.id) || draftReinspFor(k.id) || services.unissuedVisitFor(k.id));

function availableImportPanelHTML(services, acc, p) {
  const c = p.c,
    k = p.existing;
  if (!c) return "";
  const choices = p.candidates.filter((x) => x.selectable && accStatusEligible(x.status, x.type)),
    unavailable = p.candidates.filter((x) => !(x.selectable && accStatusEligible(x.status, x.type)));
  const pick = reportCasePicker(acc);
  const visibleBlockers = p.blockers.filter((b) => !(choices.length > 1 && b === "Choose the inspection result you are documenting."));
  const inspections = inspectionChoices(services, acc, choices, visibleBlockers);
  const notAvailable = unavailableInspections(services, unavailable);
  const unfinished = importUnfinishedWork(services, k);
  const label = importStartLabel(k, p);
  return html`<section class="card acc import-review"><div class="card-h"><div><h2>${c.number}</h2><p>${importReviewAddress(k, p)}</p></div><span class="pill">${raw(k ? "Existing case" : "New case")}</span></div><div class="card-b">\n    ${raw(pick)}\n    ${raw(existingCaseContinuity(p, k, unfinished))}\n    ${raw(inspections)}${raw(notAvailable)}\n    ${raw(manualDateFields(p, acc))}\n    ${raw(p.warnings.map((w) => `<p class="banner warn">${esc(w)}</p>`).join(""))}\n    ${raw(blockerBanner(visibleBlockers))}\n    ${raw("".concat(shareRecheckButton(acc)))}\n    ${raw(caseChangeDetails(k, p))}\n    \n    <p class="hint">Case details change only when you confirm. Save draft &amp; return to Workspace keeps this review on this device when saving succeeds.</p>\n    <div class="acc-go"><button class="btn ${raw(unfinished ? "" : "btn-primary")}" id="acc-go" ${raw(importGoDisabled(p))}${raw(importBlockersLink(visibleBlockers))}>${raw(label)}</button>${raw(CANCEL_IMPORT)}</div>\n  </div></section>`;
}

function importDialogBody(review) {
  if (editor.state.acc) return review();
  if (imports.LOOKUP_BUSY) return '<p role="status" aria-live="polite">Finding the available inspections…</p>';
  return html`<div role="status" aria-live="polite"><div class="banner alert"><div>${imports.LOOKUP_ERROR}</div></div></div>`;
}

const importDialogOpen = () => !!(imports.LOOKUP_BUSY || imports.LOOKUP_ERROR || editor.state.acc);

function importDialogHTML(review) {
  if (!importDialogOpen()) return "";
  const acc = editor.state.acc,
    number = acc?.cases?.[acc.caseIx || 0]?.number || editor.WORK.entry["lookup-number"] || "";
  return html`<div class="modal import-dialog" data-import-dialog><div class="modal-box" role="dialog" aria-modal="true"><div class="modal-h"><h2>Inspections for ${number || "this case"}</h2></div><div class="modal-b">${raw(importDialogBody(review))}</div><div class="modal-f">${raw(SAVE_WORK)}<button class="btn" type="button" id="acc-exit">Exit</button></div></div></div>`;
}

function accelaImportPlan(services, acc) {
  const p = newImportPlan(acc);
  const c = importPlanCase(acc, p);
  if (!c) return p;
  p.c = c;
  const par = importedCaseFields({ c, accParcel, p });
  importedSourceWarnings({ c, p, ACC_LABEL, par, services });
  const k = workspace.CASES.find((x) => accStr(x.number).toUpperCase() === accStr(c.number).toUpperCase()) || null;
  p.existing = k;
  const { visible, eligible, row } = selectImportCandidate({ importCandidates, c, k, accStatusEligible, p, acc });
  const snowCase = services.snow.isCase(k) || services.snow.matchesImport(row);
  importCandidateWarnings({ row, p, eligible, visible, hiddenRowsMessage, accStatusEligible });
  selectImportDate({ p, k, row, snowCase, acc, services });
  const src = k ? services.sourceDocFor(k.id) : null;
  p.next = k && src ? "reinspect" : "notice";
  // R53 Refresh from Accela: importing the same inspection again while its draft or worksheet is unissued
  // updates the stored Accela status instead of being refused as already used.
  p.refresh = refreshImportPending(k, row);
  importWorkReadiness({ k, p, services, src, row, INITIAL_EXISTS, NO_CASE });
  importReferralReadiness({ k, p, row });
  importInitialReadiness({ k, p, row, INITIAL_EXISTS });
  p.rule = row?.rule || null;
  snowImportReadiness({ snowCase, p, k, src, services, row });
  importCaseDifferences({ k, p, services, row, c, accNorm });
  return p;
}

async function accelaImportFromShare(services, isCurrent = () => true) {
  const acc = editor.state.acc;
  if (!acc || !acc.cases || !acc.cases.length) return;
  const caseIx = acc.caseIx || 0,
    serial = imports.LOOKUP_SERIAL;
  const active = () =>
    isCurrent() && serial === imports.LOOKUP_SERIAL && editor.state.screen === "import" && editor.state.acc === acc && (acc.caseIx || 0) === caseIx;
  if (workspace.CASEDIR?.helper) {
    await importFromHelperShare(services, acc, active);
    return;
  }
  if (!workspace.CASEDIR) return;
  if (workspace.NEEDGRANT) {
    acc.shareError = "Reconnect the shared case folder before importing.";
    return;
  }
  acc.shareError = "";
  await importFromLocalShare(services, acc, acc.cases[caseIx], active);
}

async function importFromHelperShare(services, acc, active) {
  try {
    await accelaImportCheckShared(services, acc, active);
  } catch (e) {
    if (active()) acc.shareError = e.message;
  }
}

// The browser-granted share: the single file with this case number, if any, merged while the lookup is current.
async function importFromLocalShare(services, acc, c, active) {
  const tail = (" - " + c.number + ".json").toLowerCase();
  const hits = (await services.listCaseFolder()).filter((f) => f.name.toLowerCase().endsWith(tail));
  if (!active()) return;
  if (hits.length > 1) {
    acc.shareError = "More than one shared file has this case number. Resolve the duplicate records before importing.";
    return;
  }
  const hit = hits[0];
  if (!hit) return;
  await mergeLocalShareFile(services, acc, hit, active);
}

async function mergeLocalShareFile(services, acc, hit, active) {
  try {
    const f = await (await workspace.CASEDIR.getFileHandle(hit.name)).getFile();
    const text = await f.text();
    if (!active()) return;
    const keep = { screen: editor.state.screen, dirty: workspace.DIRTY, docId: editor.state.docId };
    try {
      if (!services.loadCaseFile(text)) acc.shareError = "The existing case could not be merged. Open the existing record and resolve the conflict.";
    } finally {
      editor.state.screen = keep.screen;
      workspace.DIRTY = keep.dirty;
      editor.state.docId = keep.docId;
    }
  } catch {
    if (active()) {
      acc.shareError = "The existing case file could not be read. Reconnect the share and retry.";
      services.toast(acc.shareError);
    }
  }
}

function accelaImportBaseAccept(services) {
  const acc = editor.state.acc,
    p = accelaImportPlanWithShare(services, acc);
  // the guard is here, not only on the button
  if (p.blockers.length) {
    services.toast(p.blockers[0]);
    services.render();
    return null;
  }
  return acceptImportPlan(services, acc, p);
}

function accelaImportPanelHTML(services) {
  const acc = editor.state.acc;
  return importPanelHTML(services, acc, accelaImportPlanWithShare(services, acc));
}

// The import window is drawn in the page's dialog layer (overlay), above the Import inspection screen.

function accelaImportWindowHTML(services) {
  return importDialogHTML(() => (accelaImportCanOpen(services, editor.state.acc) ? SINGLE_INSPECTION : "") + accelaImportPanelHTML(services));
}

function accelaImportScreen(services, before = "") {
  const caseTypeChoice = html`<label class="f no-print"><span>Case workflow for a new case</span><select id="new-case-type"><option value="">Standard code violation</option><option value="snow-10.28" ${raw(editor.WORK.entry?.["new-case-type"] === "snow-10.28" ? "selected" : "")}>Snow removal (MGO 10.28)</option></select></label>`;
  return services.shell(
    "Import inspection",
    "Bring in case details",
    importDialogOpen() ? "" : SAVE_WORK, // while the import window is open it carries this action
    html`<div style="max-width:980px">\n      ${raw(before)}\n      ${raw(lookupCard())}\n      <details class="import-workflow"><summary>New-case workflow</summary>${raw(caseTypeChoice)}<p class="hint">Snow Removal records select the snow workflow automatically. Use this setting only when the source does not identify the workflow.</p></details>\n      </div>`,
  );
}

function accelaImportWorkspace(services, cid) {
  const k = kase(cid);
  if (!k) return;
  cancelCaseLookup();
  services.captureWork();
  services.preflightCase(cid, "continue existing case", () => {
    const draft = draftDocFor(cid),
      visit = draftReinspFor(cid) || services.unissuedVisitFor(cid),
      current = services.sourceDocFor(cid);
    editor.state.modal = null;
    editor.state.picker = false;
    if (draft) {
      editor.state.docId = draft.id;
      editor.state.screen = "write";
    } else if (visit) {
      editor.state.reinspId = visit.id;
      editor.state.screen = "reinspect";
    } else if (current) {
      editor.state.docId = current.id;
      editor.state.screen = "write";
    } else {
      editor.state.screen = "cases";
      // Workspace lists every case; issuedCase marks this one so it stands out.
      editor.state.issuedCase = k.id;
    }
    services.saveDrafts();
    services.render();
  });
}

async function accelaImportCheckShared(services, acc, isCurrent = () => true) {
  const number = accStr(acc.cases[acc.caseIx || 0].number).toUpperCase();
  const listing = await services.helperJSON("/cases/list");
  if (!isCurrent()) return false;
  const hits = sharedCaseHits(listing, number);
  checkLocalCaseNumbers(number);
  if (hits.length) {
    const result = await services.helperJSON("/cases/open?name=" + encodeURIComponent(hits[0].name));
    if (!isCurrent()) return false;
    mergeSharedCaseFile(services, result, number);
  }
  acc.shareError = "";
  return true;
}

function checkLocalCaseNumbers(number) {
  const locals = workspace.CASES.filter((k) => accStr(k.number).toUpperCase() === number);
  if (locals.length > 1 || locals.some((k) => k.number !== number))
    throw new Error("The local workspace has duplicate or differently capitalized case numbers. Resolve the existing record before importing.");
}

// Merges the opened shared case into the workspace without changing the screen, document or unsaved state.
function mergeSharedCaseFile(services, result, number) {
  if (accStr(result.file?.case?.number).toUpperCase() !== number)
    throw new Error("The shared filename and case number disagree. The existing record has been kept.");
  const keep = { screen: editor.state.screen, docId: editor.state.docId, dirty: workspace.DIRTY };
  let loaded;
  try {
    loaded = services.loadCaseFile(JSON.stringify(result.file));
  } finally {
    editor.state.screen = keep.screen;
    editor.state.docId = keep.docId;
    workspace.DIRTY = keep.dirty;
  }
  if (!loaded) throw new Error("The existing shared case could not be merged. Resolve the case-file or local-edit conflict before importing.");
  services.COMMITTED.set(summaryName(result.file.case), result);
}

function accelaImportSignature(services, acc) {
  const p = accelaImportPlanWithShare(services, acc);
  return stableJSON({
    caseNumber: p.c?.number,
    documents: p.existing ? docsFor(p.existing.id) : [],
    visits: p.existing ? reinspFor(p.existing.id) : [],
    sel: acc.sel,
    date: p.date,
    time: p.time,
    next: p.next,
    existing: p.existing ? caseDetails(p.existing) : null,
    diff: p.diff,
    blockers: p.blockers,
    warnings: p.warnings,
    head: p.existing ? eventsFor(p.existing.id) : [],
  });
}

function accelaImportCanOpen(services, acc) {
  const p = accelaImportPlanWithShare(services, acc),
    c = acc.cases[0];
  // R37: a Record Category of "Snow Removal" advances a new case directly to the 10.28 snow citation draft.
  return (
    !p.existing &&
    (p.next === "notice" || (p.next === "snow" && services.snow.matchesImport(p.row))) &&
    !p.blockers.length &&
    !p.warnings.length &&
    c.rows.filter((r) => r.selectable && accStatusEligible(r.status, r.type)).length === 1 &&
    p.row?.typeKey === "initial" &&
    accStatusEligible(p.row.status, p.row.type)
  );
}

// Shows the retrieved case, or accepts it directly when it is a single eligible new case.

async function accelaImportOpenResult(services, acc, active) {
  editor.state.acc = acc;
  editor.WORK.acc = clone(acc);
  if (!(await services.saveDrafts()))
    throw new Error("Case retrieved, but this device could not save the review. Keep the page open or download a workspace backup.");
  // Every result opens in the import window for review; nothing is imported until the inspector confirms it.
  if (active())
    services.toast(
      accelaImportCanOpen(services, acc)
        ? "One inspection is available — review it and confirm the import"
        : "Case retrieved — review the inspection and details",
    );
}

// The looked-up case report, or null when the lookup is no longer current.
async function fetchCaseReport(services, number, controller, active) {
  if (!(await services.saveDrafts()))
    throw new Error("Your search could not be saved on this device. Keep this screen open or download a workspace backup.");
  if (!active()) return null;
  const { response, result } = await requestCase(number, controller);
  if (!active()) return null;
  if (!response.ok || !result.ok) throw new Error(result.error || "The case lookup could not be completed.");
  return sqlReport(result, number);
}

// A shared-record problem is shown on the review; false only when the lookup stopped being current.
async function checkRetrievedShare(services, acc, active) {
  try {
    if (!(await accelaImportCheckShared(services, acc, active))) return false;
  } catch (e) {
    acc.shareError = e.message;
  }
  return true;
}

async function accelaImportFind(services) {
  const lookup = beginLookup(services);
  if (!lookup) return;
  const { number, serial, controller, active, timer } = lookup;
  try {
    const acc = await fetchCaseReport(services, number, controller, active);
    if (!acc || !active()) return;
    if (!(await checkRetrievedShare(services, acc, active))) return;
    if (!active()) return;
    await accelaImportOpenResult(services, acc, active);
  } catch (error) {
    if (active()) imports.LOOKUP_ERROR = lookupFailureMessage(error);
  } finally {
    await endLookup(services, serial, timer);
  }
}

/* R59: any eligible listed candidate of the current case can be chosen. R62: an inspection already used on the
 case is not listed, so it cannot be chosen. Each change bumps the selection token. */

function accelaImportSelect(services, index) {
  const acc = editor.state.acc,
    c = acc?.cases?.[acc.caseIx || 0];
  if (
    !c ||
    !(accelaImportPlanWithShare(services, acc).candidates || []).some((r) => r.i === index && r.selectable && accStatusEligible(r.status, r.type))
  )
    return false;
  acc.sel = index;
  imports.ACC_SELECTION_SERIAL++;
  return true;
}

async function accelaImportConfirm(services, LOOKUP_READY) {
  const acc = editor.state.acc;
  if (imports.LOOKUP_BUSY || !acc) return;
  imports.LOOKUP_ERROR = "";
  acc.shareError = "";
  const before = accelaImportSignature(services, acc);
  imports.LOOKUP_BUSY = true;
  const serial = ++imports.LOOKUP_SERIAL,
    selection = imports.ACC_SELECTION_SERIAL,
    selected = acc.sel;
  // A shared-record result started for an earlier selection never confirms the current one.
  const sameSelection = () => selection === imports.ACC_SELECTION_SERIAL && acc.sel === selected;
  const active = () => serial === imports.LOOKUP_SERIAL && editor.state.screen === "import" && editor.state.acc === acc && sameSelection();
  services.render();
  try {
    if (!(await confirmSharedRecord(services, acc, active)) || !active()) return;
    if (before !== accelaImportSignature(services, acc)) {
      services.toast("The shared record changed. Review the refreshed details and confirm again.");
      return;
    }
    LOOKUP_READY.add(acc);
    try {
      accelaImportAccept(services, LOOKUP_READY);
    } finally {
      LOOKUP_READY.delete(acc);
    }
  } catch (e) {
    if (active()) acc.shareError = e.message;
  } finally {
    await finishImportConfirm(services, acc, serial, sameSelection);
  }
}

// Rechecks the shared record (helper or browser-granted share); false when the confirmation is no longer current.
async function confirmSharedRecord(services, acc, active) {
  if (workspace.CASEDIR?.helper || liveSource(acc.source)) return (await accelaImportCheckShared(services, acc, active)) && active();
  await accelaImportFromShare(services, active);
  return active();
}

async function finishImportConfirm(services, acc, serial, sameSelection) {
  if (serial !== imports.LOOKUP_SERIAL) return;
  imports.LOOKUP_BUSY = false;
  if (!sameSelection() && editor.state.acc === acc) services.toast("The selected inspection changed. Review it and confirm again.");
  await services.saveDrafts();
  services.render();
}

function accelaImportPlanWithShare(services, acc) {
  const p = accelaImportPlan(services, acc);
  if (acc) {
    if (acc.shareError) p.blockers.push(acc.shareError);
    if (p.existing && docsFor(p.existing.id).some((d) => d.pendingIssue || d.pendingAmendment))
      p.blockers.push("Confirm the pending document save on this case before importing new details.");
  }
  return p;
}

function accelaImportAccept(services, LOOKUP_READY) {
  if ((liveSource(editor.state.acc?.source) || workspace.CASEDIR?.helper) && !LOOKUP_READY.has(editor.state.acc)) {
    services.toast("Check the shared record before confirming this lookup.");
    return null;
  }
  const direct = liveSource(editor.state.acc?.source);
  const result = accelaImportBaseAccept(services);
  if (result && direct) {
    delete editor.WORK.entry["lookup-number"];
    services.scheduleDraftSave();
  }
  return result;
}

export function createAccelaImport(services) {
  /* Accela inspection import: report columns, type/status rules, report parsing, import candidates,
   the review plan and panel, the live case report lookup and acceptance. */

  const LOOKUP_READY = new WeakSet();
  // The import operations are module functions below; this owner binds its services and lookup-ready set.
  const baseLookupPlan = (...args) => accelaImportPlan(services, ...args);
  const accelaFromShare = (...args) => accelaImportFromShare(services, ...args);
  const baseLookupAccept = (...args) => accelaImportBaseAccept(services, ...args);
  const accelaPanel = (...args) => accelaImportPanelHTML(services, ...args);
  const importWindowHTML = (...args) => accelaImportWindowHTML(services, ...args);
  const screenImport = (...args) => accelaImportScreen(services, ...args);
  const openImportWorkspace = (...args) => accelaImportWorkspace(services, ...args);
  const checkLookupShared = (...args) => accelaImportCheckShared(services, ...args);
  const lookupPlanSignature = (...args) => accelaImportSignature(services, ...args);
  const lookupCanOpen = (...args) => accelaImportCanOpen(services, ...args);
  const findDatabaseCase = (...args) => accelaImportFind(services, ...args);
  const selectImportInspection = (...args) => accelaImportSelect(services, ...args);
  const confirmDatabaseCase = (...args) => accelaImportConfirm(services, LOOKUP_READY, ...args);
  const accelaPlan = (...args) => accelaImportPlanWithShare(services, ...args);
  const acceptAccela = (...args) => accelaImportAccept(services, LOOKUP_READY, ...args);
  return {
    ACC_COLS,
    ACC_REQUIRED,
    ACC_LABEL,
    inspectionKind,
    statusRule,
    hiddenImportRow,
    accStatusEligible,
    ACC_CASEFIELDS,
    accStr,
    accNorm,
    accTime,
    accInspector,
    LOOKUP_READY,
    SQL_COLUMNS,
    accelaTable,
    baseLookupPlan,
    accelaFromShare,
    baseLookupAccept,
    screenImport,
    importWindowHTML,
    openImportWorkspace,
    lookupCard,
    cancelCaseLookup,
    checkLookupShared,
    findDatabaseCase,
    selectImportInspection,
    confirmDatabaseCase,
    accelaPlan,
    acceptAccela,
    accHM,
    accSerial,
    accWhen,
    accParcel,
    applyImportRule,
    accelaPanel,
    sqlReport,
    lookupPlanSignature,
    lookupCanOpen,
  };
}
