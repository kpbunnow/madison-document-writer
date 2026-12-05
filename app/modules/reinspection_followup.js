/* Follow-up drafting and worksheet checks from a reinspection (moved from reinspection.js in original order). */
import { citationOnlyItem } from "./citation_disposition.js";
import { doc, unchecked, recordHead, kase, insp, originalNotice, docCase, openItems, isReferredCase } from "./writer_queries.js";
import { supplemental, isEffective, ocOf, distinctDues } from "./document_rules.js";
import { editorState as editor } from "./editor_state.js";
import { FOLLOWUP_TYPES, narrativeFirstDate, narrativeSourceLabel, narrativeFinding } from "./reinspection_rules.js";
import { clone } from "./record_values.js";
import { DOC_TYPES, courtTime, OUTCOMES, REFERRED_ONLY } from "./document_types.js";
import { recordDay } from "../assets/shared.js";
import { workspaceState as workspace } from "./workspace_state.js";
import { canonicalOrdinance } from "./citation_policy.js";
import { checkTarget, checkAttr } from "./presentation_format.js";
import { daysBetween } from "./calendar.js";

export function followupItemDue(it, res, type, hasHistory, cleared) {
  // A Reinspection Notice never changes a due date: every item keeps the date it was already assigned.
  return citationOnlyItem(it)
    ? ""
    : (hasHistory && type !== "compliance") || it.withdrawn
      ? ""
      : cleared || type === "compliance" || type === "reinspectionNotice"
        ? it.due
        : res.due;
}

/* Follow-up drafting calculations consume an explicit view of lookups (reinspectionFollowupLookups). Each lookup reads
   the service binding at call time, at the same point and in the same order as before. */
export function followupItemNumber(it, pos) {
  return it.no || String((pos.get(it.id) || 0) + 1);
}

export function followupItemNote(res, cleared) {
  return cleared ? "" : String(res.note || "").trim();
}

export function followupDraftItem(view, r, type, hasHistory, pos, it) {
  const res = r.results[it.id] || {},
    cleared = res.oc === "corrected",
    note = followupItemNote(res, cleared);
  return {
    ...it,
    id: view.uid("x"),
    no: followupItemNumber(it, pos),
    due: followupItemDue(it, res, type, hasHistory, cleared),
    done: cleared,
    doneOn: cleared ? res.on || r.date : "",
    note,
    noteOn: note ? res.on || r.date : "",
    hist: hasHistory ? view.itemHistory(r.caseId, followupItemNumber(it, pos)) : null,
    cite: type === "citation" && !cleared && !!res.cite,
    srcItemId: it.id,
  };
}

export function reopenFollowupDraft(services, r) {
  // only an existing document closes the worksheet; a discarded one leaves
  // it open to write the follow-up again
  if (r.docId && !doc(r.docId)) r.docId = null;
  if (r.docId && (doc(r.docId)?.draft || !supplemental(doc(r.docId)))) {
    editor.state.docId = r.docId;
    editor.state.screen = "write";
    services.ui.render();
    return true;
  }
  return false;
}

export function followupWorksheetRefusal(r, type, view) {
  const unavailable = view.eligibility(r, type);
  if (unavailable) return { t: unavailable };
  const faults = view.worksheetFaults(r, type);
  if (faults.length) return { t: faults[0] };
  if (view.unchecked(r).length) return { t: "Choose an outcome for every item first" };
  if (!view.validISO(r.date) || r.date > view.today()) return { t: "Enter a valid inspection date" };
  return null;
}

// The refusal for a follow-up draft, in the original order, or null when it may be written.
export function followupDraftRefusal(r, type, src, carry, view) {
  if (!src || !isEffective(src) || (!r.draft && !r.recordedAt)) return { t: "Open a current reinspection worksheet first" };
  if (!FOLLOWUP_TYPES.includes(type)) return { t: "Choose an available follow-up type." };
  return followupWorksheetRefusal(r, type, view) || followupCarryRefusal(type, carry);
}

export function followupCarryRefusal(type, carry) {
  if (type !== "compliance" && !carry.length) return { t: "Nothing outstanding to carry forward" };
  if (type === "compliance" && carry.length) return { t: "Items are still outstanding — a compliance letter closes every item" };
  return null;
}

export function followupDraftAllowed(services, r, type, src, carry) {
  const refusal = followupDraftRefusal(r, type, src, carry, reinspectionFollowupLookups(services));
  if (refusal) services.ui.toast(refusal.t);
  return !refusal;
}

export function followupDraftHeader(view, r, type, hasHistory) {
  return {
    id: view.uid("d"),
    caseId: r.caseId,
    type: type,
    created: view.today(),
    status: "Draft",
    draft: true,
    mailed: view.today(),
    cc: "",
    cits: {},
    ...(hasHistory || type === "citation" || type === "reinspectionNotice" ? { authoringVersion: 16 } : {}),
  };
}

export function followupDraftSource(view, r, src) {
  return {
    fromReinspId: r.id,
    fromDocId: src.id,
    expectedHead: r.draft ? r.expectedHead || view.head(r.caseId) : view.head(r.caseId),
    replaces: r.replaces || "",
    ...(r.importInspection ? { importInspection: clone(r.importInspection) } : {}),
    inspectorId: r.inspectorId || view.caseOf(r.caseId).inspectorId,
    inspDate: r.date || "",
    inspTime: r.time || "",
  };
}

// The follow-up draft as first written: header, recorded visit source and every carried item, in key order.
export function followupDraftFor(view, r, type, src) {
  const pos = new Map(src.items.map((it, i) => [it.id, i]));
  const hasHistory = !!(DOC_TYPES.find((t) => t.id === type) || {}).history || type === "compliance";
  const nd = {
    ...followupDraftHeader(view, r, type, hasHistory),
    ...followupDraftSource(view, r, src),
    items: src.items.map((it) => followupDraftItem(view, r, type, hasHistory, pos, it)),
  };
  if (hasHistory) nd.items.forEach((it) => (it.hist = view.itemInspectionHistory(nd, it)));
  return nd;
}

export function buildFollowupDraft(services, r, type, src) {
  return followupDraftFor(reinspectionFollowupLookups(services), r, type, src);
}

// The live reads follow-up permission and drafting use; every service is resolved when the lookup is called.
export function reinspectionFollowupLookups(services) {
  return {
    eligibility: (r, type) => services.authoring.newDocuments.eligibility?.(r, type),
    worksheetFaults: (r, type) => services.inspection.worksheetFaults(r, type),
    unchecked,
    validISO: (value) => services.inspection.validISO(value),
    today: () => recordDay(today),
    uid: (prefix) => services.inspection.uid(prefix),
    itemHistory: (caseId, no) => services.inspection.itemHistory(caseId, no),
    itemInspectionHistory: (d, it) => services.inspection.itemInspectionHistory(d, it),
    head: recordHead,
    caseOf: kase,
  };
}

export function prepareFollowupCitations(services, r, src, nd, narrativeFor) {
  if (!nd.items.some((i) => i.cite)) {
    workspace.DOCS = workspace.DOCS.filter((x) => x.id !== nd.id);
    services.ui.toast("Select the items to cite on the inspection worksheet.");
    return false;
  }
  nd.items
    .filter((i) => i.cite)
    .forEach((i) => {
      const sections = (i.sections || []).map(canonicalOrdinance),
        ord = sections.length === 1 ? sections[0] : "";
      nd.cits[i.id] = {
        deptId: insp(nd.inspectorId).badge || "",
        num: services.authoring.citationNumber(),
        courtTime: courtTime(),
        comment: narrativeFor(r, src.items.find((x) => x.id === i.srcItemId) || i),
        ord,
        preparedSections: sections,
        autoFilledCharge: !!ord,
        desc: String(i.title || "").toUpperCase(),
        issued: recordDay(today),
        courtDate: services.authoring.nextCourtDate(recordDay(today)),
        depositMode: "schedule",
      };
      services.authoring.applyDeposit(nd, i.id, ord);
    });

  return true;
}

export const followupTypeLabel = (type) => (DOC_TYPES.find((t) => t.id === type) || {}).label;

export function followupCarriedSummary(type, carry, n, cl) {
  return (
    (followupTypeLabel(type) || type) +
    " started \u2014 " +
    carry.length +
    " outstanding" +
    (cl ? ", " + cl + " shown as corrected" : "") +
    (n ? ", " + n + " citation" + (n === 1 ? "" : "s") : "")
  );
}

export function followupDraftMessage(type, carry, n, cl) {
  if (type === "compliance") return "Compliance letter drafted — review and issue it to close the case";
  if (type === "referral" || type === "referralUpdate")
    return followupTypeLabel(type) + " started \u2014 " + carry.length + " item" + (carry.length === 1 ? "" : "s") + " still outstanding";
  return followupCarriedSummary(type, carry, n, cl);
}

export function reinspectionNarrativeFor(services, r, it) {
  const k = kase(r.caseId),
    src = doc(r.sourceDocId),
    oc = ocOf(r, it.id),
    res = r.results[it.id] || {};
  const firstDate = narrativeFirstDate(k, originalNotice(r.caseId));
  const what = String(it.title || "the violation").replace(/\.$/, "");
  const label = narrativeSourceLabel(src);
  const art = /^[AEIOU]/i.test(label) ? "An " : "A ";
  return (
    "Initial inspection on " +
    services.inspection.fmtDate(firstDate) +
    " documented the following violation: " +
    what +
    ". " +
    art +
    label.toLowerCase() +
    " was issued with a compliance date of " +
    services.inspection.fmtDate(it.due) +
    ". Re-inspection on " +
    services.inspection.fmtDate(res.on || r.date) +
    " found " +
    narrativeFinding(oc) +
    "." +
    (res.note ? " " + String(res.note).trim().replace(/\s+/g, " ") : "")
  );
}

/* Worksheet checks are calculated from the visit and an explicit view of lookups (reinspectionWorksheetLookups),
   each read at the original point and in the original order. */
export const worksheetDueTarget = (i) => checkTarget('[data-ridue="' + checkAttr(i.id) + '"]', "Item " + i.no + " new due date");

export function worksheetDateChecks(r, src, view, add) {
  const initial = view.caseOf(src).date || "",
    earliest = view.inspectionOf(src).date || initial;
  if (!view.validISO(r.date) || r.date > view.today() || r.date < earliest)
    add("Inspection date must be between the source inspection and today.", "#ri-date", "Reinspection date");
  if (!view.parseTime(r.time)) add("Enter the reinspection time before generating a document.", "#ri-time", "Reinspection time");
  if (!view.inspectorOf(r.inspectorId).name) add("Select the inspector who performed this inspection.", "#ri-insp", "Inspector");
  return initial;
}

export function worksheetItemCheck({ r, i, initial, dueRelevant, view, add, out }) {
  const res = r.results[i.id] || {},
    on = res.manualDate ? res.on : res.on || r.date;
  if (i.done || i.withdrawn || citationOnlyItem(i)) return;
  if (!OUTCOMES.some((o) => o.id === res.oc)) {
    add("Item " + i.no + ": choose an outcome.", '[data-setoc][data-item="' + checkAttr(i.id) + '"]', "Item " + i.no + " outcome");
    return;
  }
  if (!view.validISO(on) || on < initial || on > r.date)
    add(
      "Item " + i.no + ": result date must be between the initial inspection and this visit.",
      '[data-ridate="' + checkAttr(i.id) + '"]',
      "Item " + i.no + " result date",
    );
  worksheetItemDueCheck({ i, res, dueRelevant, view, out });
}

export function worksheetItemDueCheck({ i, res, dueRelevant, view, out }) {
  if (dueRelevant && res.oc !== "corrected" && !view.dueCheck(res.due, view.today()).ok)
    out.push({
      ok: false,
      soft: true,
      t: "Item " + i.no + ": set a future due date for an extension or citation. Referrals need no due date.",
      targets: [worksheetDueTarget(i)],
    });
}

export function worksheetDueChecks(r, dueRelevant, view, out) {
  if (dueRelevant && distinctDues(view.dueContext(r, true)).length > 3)
    out.push({
      ok: false,
      t: "Use no more than three distinct due dates for an extension or citation.",
      targets: view.dueContext(r, true).map(worksheetDueTarget),
    });
  const spacing = view.dueSpacing(r);
  if (dueRelevant && spacing.length) {
    const items = [...new Map(spacing.flatMap((x) => x.items).map((i) => [i.id, i])).values()];
    out.push({ ok: false, t: "Keep distinct due dates at least seven days apart.", targets: items.map(worksheetDueTarget) });
  }
}

// Every worksheet check for a recorded visit, in display order; [] when its source document is gone.
export function worksheetCheckList(r, view) {
  const src = view.documentOf(r.sourceDocId);
  if (!src) return [];
  const out = [],
    add = (t, selector, label) => out.push({ ok: false, t, targets: [checkTarget(selector, label)] });
  const dueRelevant =
    !r.followupIntent || r.followupIntent === "undecided" || ["extension", "bestInterestExtension", "citation"].includes(r.followupIntent);
  const initial = worksheetDateChecks(r, src, view, add);
  src.items.forEach((i) => worksheetItemCheck({ r, i, initial, dueRelevant, view, add, out }));
  worksheetDueChecks(r, dueRelevant, view, out);
  for (const t of view.worksheetFaults(r))
    if (!out.some((c) => c.t === t) && !/outcome|Result dates/.test(t))
      out.push({ ok: false, t, targets: [checkTarget('[data-nav="cases"]', "Open case in Workspace", "workspace")] });
  return out;
}

// The live reads worksheet checks use; every service is resolved when the lookup is called.
export function reinspectionWorksheetLookups(services) {
  return {
    documentOf: doc,
    caseOf: docCase,
    inspectorOf: insp,
    inspectionOf: (d) => services.inspection.inspAt(d),
    validISO: (value) => services.inspection.validISO(value),
    parseTime: (value) => services.inspection.parseTime(value),
    dueContext: (r, all) => services.inspection.dueContext(r, all),
    // The spacing service is resolved before its due context, exactly as the original expression did.
    dueSpacing: (r) => services.inspection.dueDateSpacingConflicts(services.inspection.dueContext(r, true)),
    worksheetFaults: (r) => services.inspection.worksheetFaults(r),
    dueCheck: (due, from) => reinspectionDueCheck(services, due, from),
    today: () => recordDay(today),
  };
}

export function reinspectionWorksheetChecks(services, r) {
  return worksheetCheckList(r, reinspectionWorksheetLookups(services));
}

export function reinspectionDueCheck(services, due, from) {
  if (!due) return { ok: false, msg: "Needs a new due date" };
  if (!services.inspection.validISO(due) || !services.inspection.validISO(from || recordDay(today)))
    return { ok: false, msg: "Enter a real calendar date" };
  const n = daysBetween(from || recordDay(today), due);
  if (n < 1) return { ok: false, msg: "Must be a future date" };
  if (n < 7) return { ok: true, warn: true, msg: n + " day" + (n === 1 ? "" : "s") + " — unusually short" };
  if (n > 180) return { ok: true, warn: true, msg: n + " days — unusually long" };
  return { ok: true, msg: n + " days" };
}

export function reinspectionDocFromReinspection(services, r, type) {
  if (reopenFollowupDraft(services, r)) return;
  const src = doc(r.sourceDocId),
    carry = openItems(r);
  if (!followupDraftAllowed(services, r, type, src, carry)) return;
  const nd = buildFollowupDraft(services, r, type, src);
  workspace.DOCS.unshift(nd);
  if (REFERRED_ONLY.indexOf(type) < 0 && isReferredCase(r.caseId)) {
    workspace.DOCS = workspace.DOCS.filter((x) => x.id !== nd.id);
    services.ui.toast("This case is with the City Attorney — only an updated referral or a compliance letter can be written now");
    return;
  }
  if (type === "citation" && !prepareFollowupCitations(services, r, src, nd, (...args) => reinspectionNarrativeFor(services, ...args))) return;
  r.docId = nd.id;
  editor.state.docId = nd.id;
  editor.state.screen = "write";
  workspace.DIRTY = true;
  services.authoring.saveDrafts();
  services.ui.render();
  if (type === "citation") services.authoring.depositStep.openNext(nd);
  const n = nd.items.filter((i) => i.cite).length,
    cl = nd.items.filter((i) => i.done).length;
  services.ui.toast(followupDraftMessage(type, carry, n, cl));
}
