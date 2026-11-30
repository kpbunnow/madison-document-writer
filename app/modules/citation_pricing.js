import { startupState as startup } from "./startup_state.js";
import { workspaceState as workspace } from "./workspace_state.js";
import { editorState as editor } from "./editor_state.js";
/* Scoped UI/peer services are supplied by core; read them only when an action runs. */
import { normParcel } from "../assets/shared.js";
import { ownValue, assignOwnData } from "./record_values.js";

import { correctionSource, doc, docCase } from "./writer_queries.js";
import { daysBetween, validISO } from "./calendar.js";
import { itemLibraryKey } from "./document_rules.js";
import {
  CITATION_POLICY,
  canonicalOrdinance,
  cents,
  refreshDraftPricing,
  resolveCitationAmount,
  defendantKey,
  sameSite,
  siteBasis,
  tierLabel,
  tierOrdinal,
  withinWindow,
} from "./citation_policy.js";
import { authFetch } from "./helper_transport.js";
/* Mutable drafts only. Frozen documents and pending save identities are untouched. */
function refreshDraftDepositRequests(services, key, d) {
  for (const [id, request] of Object.entries(d.depositRequests || {})) {
    const item = d.items.find((i) => i.id === id && i.cite && !i.withdrawn);
    // R59: a charge still being typed is priced when it is committed, as for drafted citations below.
    if (!item || Object.hasOwn(request, "ordEditingFrom")) continue;
    const price = resolveCitationAmount({
      ordinance: request.ord,
      libraryItem: key(item),
      entryId: request.scheduleEntryId,
      tier: request.tier || 1,
      date: services.citationPricingDate(request, d),
      measurements: request.measurements || {},
    });
    if (price.kind === "priced" && !request.measurementFields?.length) {
      d.cits = d.cits || {};
      assignOwnData(d.cits, { [id]: { ...request, ...price, depositMode: "schedule" } });
      delete d.cits[id].kind;
      delete d.cits[id].reason;
      delete d.cits[id].reconfirmDeposit;
      delete d.depositRequests[id];
    } else if (price.kind === "needs-measurement") {
      request.measurementFields = price.fields;
      request.reason = price.reason;
    }
  }
}

// The warning names the schedule's own warning period (90 days for every current schedule).
export function refreshPricingWarning(c, f, date, history) {
  c.pricingWarning = history.some((x) => x.differentOwner)
    ? "Prior citation at this property was issued to a different owner"
    : f?.rule?.priorCitationWarningDays && history.some((x) => daysBetween(x.date, date) < f.rule.priorCitationWarningDays)
      ? "A prior " + c.ord + " citation for this respondent is under " + f.rule.priorCitationWarningDays + " days old."
      : "";
}

function refreshPricingSiteMatch(d, c, f, respondent) {
  const siteWindow = f && (f.window === "site" || f.window?.kind === "site-season");
  if (siteWindow && d.authoringVersion >= 10) {
    c.siteMatch = siteBasis(respondent);
    const what = f.window?.kind === "site-season" ? "Prior snow citations" : "Prior citations at this property";
    const note =
      c.siteMatch === "address"
        ? "Matched prior citations by address; no parcel number."
        : c.siteMatch === "unavailable"
          ? what + " could not be checked for this property."
          : "";
    if (note) c.pricingWarning = (c.pricingWarning ? c.pricingWarning + ". " : "") + note;
  } else delete c.siteMatch;
}

// The lookup is read, and its arguments evaluated, in the original order; an incomplete pricing date resolves nothing.
function draftPricingEntry(services, key, d, i, c) {
  const lookup = services.lookupForf,
    ordinances = [c.ord],
    libraryKey = key(i),
    entryId = c.scheduleEntryId,
    date = services.citationPricingDate(c, d);
  return validISO(date) ? lookup.call(services, ordinances, libraryKey, entryId, date) : null;
}

function refreshDraftPricingHistory(services, key, priorOffenses, d, i, c, respondent, staged) {
  // An unreadable pricing date still refuses the refresh here ("Enter a valid pricing date."); Writer callers that must
  // keep an incomplete draft editable handle that refusal (citation_policy.js refreshDraftPricing).
  const f = services.lookupForf([c.ord], key(i), c.scheduleEntryId, services.citationPricingDate(c, d)),
    date = c.violDate || services.inspAt(d).date;
  const history = priorOffenses({
    ordinanceEntry: f,
    respondent,
    parcel: normParcel(respondent.parcel) || respondent.address,
    violationDate: date,
    excludeId: d.correction?.targetId || d.id,
    staged,
  });
  c.countedOffenses = history;
  c.computedTier = history.length + 1;

  refreshPricingWarning(c, f, date, history);
  refreshPricingSiteMatch(d, c, f, respondent);
  return { f, date };
}

function refreshDraftManualPrice(services, d, c) {
  if (c.depositMode && c.depositMode !== "schedule") {
    const at = services.citationPricingDate(c, d);
    try {
      if (c.depositMode === "total") delete c.assessments;
      c.pricedOn = at;
      c.policyVersionHash = CITATION_POLICY.versionHash;
    } catch {
      /* The date check identifies incomplete dates. */
    }
  }
}

function applyDraftScheduledPrice(d, i, c, priced) {
  if (priced.kind === "priced") {
    Object.assign(c, priced);
    delete c.kind;
    delete c.reconfirmDeposit;
  } else if (priced.kind !== "needs-measurement" && cents(c.amount) > 0) {
    c.reconfirmDeposit = true;
    c.depositReason = priced.reason;
  } else {
    d.depositRequests = d.depositRequests || {};
    assignOwnData(d.depositRequests, { [i.id]: { ...c, reason: priced.reason, measurementFields: priced.fields || [] } });
    delete d.cits[i.id];
  }
}

function refreshDraftPriceDescription(services, d, i, c, f, priced) {
  if (priced.rowDescription && (!c.descEdited || priced.rowSelectionNotice)) c.desc = priced.rowDescription.toUpperCase().replace(/\.$/, "");
  else if (!c.descEdited)
    c.desc = String(services.snow.is(d) ? CITATION_POLICY.snowDefaultDescription : i.title || f?.desc || "")
      .toUpperCase()
      .replace(/\.$/, "");
}

function refreshDraftScheduledPrice(services, key, d, i, c, f) {
  if ((c.depositMode || "schedule") === "schedule") {
    const ordinal = String(c.tierOverrideSource || "").trim().length >= 10 ? tierOrdinal(c.tierOverride) : c.computedTier;
    c.tier = tierLabel(ordinal);

    const priced = resolveCitationAmount({
      ordinance: c.ord,
      libraryItem: key(i),
      entryId: c.scheduleEntryId,
      tier: ordinal,
      date: services.citationPricingDate(c, d),
      measurements: c.measurements || {},
    });

    applyDraftScheduledPrice(d, i, c, priced);
    refreshDraftPriceDescription(services, d, i, c, f, priced);
  }
}

function priorRecordMatch(k, ordinanceEntry, respondent) {
  const siteSeason = ordinanceEntry.window?.kind === "site-season",
    differentOwner =
      String(k.owner || "")
        .trim()
        .toUpperCase() !==
      String(respondent.owner || "")
        .trim()
        .toUpperCase();
  if (siteSeason && differentOwner && !CITATION_POLICY.snowCountPriorDifferentOwner) return null;
  if (
    ordinanceEntry.window === "site" || siteSeason
      ? !sameSite(k, respondent)
      : !defendantKey(respondent) || defendantKey(k) !== defendantKey(respondent)
  )
    return null;
  return { siteSeason, differentOwner };
}

// The item's citation and violation date when it counts toward this charge's prior offenses; null otherwise.
function countedPriorCitation(services, key, { case: k, document: d }, i, { ordinanceEntry, violationDate }, seen) {
  if (!i.cite || i.withdrawn) return null;
  const c = ownValue(d.cits, i.id),
    f = c && services.lookupForf([c.ord], key(i), c.scheduleEntryId, c.pricedOn || c.issued);
  const date = c?.violDate || d.inspDate || k.date;
  if (f?.id !== ordinanceEntry.id || !withinWindow(date, violationDate, f.window) || seen.has(c.num)) return null;
  return { c, date };
}

function appendPriorCitations(services, key, record, query, out, seen) {
  const { ordinanceEntry, respondent } = query;
  const k = record.case,
    d = record.document;
  const match = priorRecordMatch(k, ordinanceEntry, respondent);
  if (!match) return;
  const { siteSeason, differentOwner } = match;
  for (const i of d.items || []) {
    const counted = countedPriorCitation(services, key, record, i, query, seen);
    if (!counted) continue;
    const { c, date } = counted;
    seen.add(c.num);
    out.push({
      number: c.num,
      date,
      caseNumber: k.number,
      ...(siteSeason ? { differentOwner, inspectionId: (d.inspDate || k.date) + "T" + (d.inspTime || k.time || "") } : {}),
    });
  }
}

// Counted prior citations: shared and local issued citations for the respondent or site, then this issuance's earlier ones.
function pricingPriorOffenses(services, key, shared, { ordinanceEntry, respondent, violationDate, excludeId = "", staged = [] }) {
  if (!ordinanceEntry) return [];
  const records = shared
      .filter((x) => x.case.number !== respondent.number)
      .concat(
        workspace.DOCS.filter((d) => !d.draft && !d.void && !d.superseded && d.type === "citation" && d.id !== excludeId).map((d) => ({
          case: docCase(d),
          document: d,
        })),
      ),
    out = [],
    seen = new Set();
  const query = { ordinanceEntry, respondent, violationDate };
  for (const record of records) appendPriorCitations(services, key, record, query, out, seen);
  return out.concat(
    staged
      .filter((s) => s.entryId === ordinanceEntry.id && withinWindow(s.date, violationDate, ordinanceEntry.window))
      .map((s) => ({ number: s.number, date: s.date, caseNumber: respondent.number, prepared: true })),
  );
}

// An unchanged charge on a correction keeps its original deposit.
function pricingUnchangedCorrection(d, i, c) {
  const original = ownValue(correctionSource(d)?.cits, i.id);
  return original &&
    canonicalOrdinance(original.ord) === canonicalOrdinance(c.ord) &&
    !(d.authoringVersion >= 9 && c.overrideBasis && c.overrideBasis.authorizationId !== original.overrideBasis?.authorizationId)
    ? original
    : null;
}

// Whether an issued citation's charge resolves to a priced schedule amount.
function pricingDetermined(d, i, c) {
  return (
    d?.authoringVersion >= 8 &&
    !c.historicalDeposit &&
    resolveCitationAmount({
      ordinance: c.ord,
      libraryItem: itemLibraryKey(i) || "",
      entryId: c.scheduleEntryId,
      tier: c.tier || 1,
      date: c.pricedOn || c.issued,
      measurements: c.measurements || {},
    }).kind === "priced"
  );
}

// A charge outside the item's current sections needs its approved source.
function pricingChargeFault(d, i, c) {
  if (!c.preparedSections) return "";
  const sections = (i.sections || []).map(canonicalOrdinance).filter(Boolean);
  if (sections.includes(canonicalOrdinance(c.ord))) return "";
  return String(c.differentChargeSource || "").trim().length >= 10
    ? ""
    : "Choose a charge from the item’s current sections, or confirm a different charge with its approved source.";
}

// The charge card's pricing explanation: schedule basis, computed tier and counted citations.
function citationPricingHint(services, key, d, i, c) {
  const f = draftPricingEntry(services, key, d, i, c),
    history = (c.countedOffenses || [])
      .map((x) => x.number + " (" + x.date + ", " + x.caseNumber + (x.prepared ? ", prepared in this issuance" : "") + ")")
      .join("; ");
  return (
    (i.citationReviewNotice ? i.citationReviewNotice + ". " : "") +
    (c.rowSelectionNotice ? c.rowSelectionNotice + ". " : "") +
    (c.pricingWarning ? c.pricingWarning + " " : "") +
    (c.historicalDeposit
      ? "Retained original citation deposit."
      : f
        ? f.why + " [" + f.resolvedVia + "]. " + f.raw
        : "No matching verified schedule. Choose an approved base or total and record its source.") +
    " Computed tier: " +
    (c.tier || "1st") +
    ". Counted citations: " +
    (history || "none") +
    "."
  );
}

// Refresh citation history (button) reloads shared history for the open draft.
function registerCitationHistoryRefresh(services, loadShared) {
  document.addEventListener("click", (e) => {
    if (!e.target.closest?.("[data-refresh-citation-history]")) return;
    const d = doc(editor.state.docId);
    if (!d || !d.draft || d.pendingAmendment) return;
    void loadShared(d, true).then((ok) => {
      if (editor.state.docId !== d.id) return;
      if (!ok) services.toast("Shared citation history is unavailable. Reconnect and try Refresh citation history.");
      services.renderKeep();
    });
  });
}

// Re-price each cited item of a draft in order; earlier items in the same issuance count toward later ones.
function refreshDraftCitations(services, key, priorOffenses, unchangedCorrection, d) {
  const respondent = docCase(d),
    staged = [];
  for (const i of d.items.filter((i) => i.cite && !i.withdrawn)) {
    const c = ownValue(d.cits, i.id);
    if (!c || Object.hasOwn(c, "ordEditingFrom")) continue;
    const original = unchangedCorrection(d, i, c);
    if (original) {
      c.historicalDeposit = true;
      continue;
    }
    delete c.historicalDeposit;
    const { f, date } = refreshDraftPricingHistory(services, key, priorOffenses, d, i, c, respondent, staged);
    refreshDraftManualPrice(services, d, c);
    refreshDraftScheduledPrice(services, key, d, i, c, f);

    if (f && c.ord) staged.push({ entryId: f.id, date, number: c.num });
  }
}

// Loading shared history only re-prices the draft: an issue date still being typed stays a readiness fault, not a failed load.
const refreshForSharedHistory = (refresh, d) => refreshDraftPricing({ refresh }, d);

export function initCitationPricing(services) {
  let shared = [],
    busy = null,
    loadedAt = 0,
    localHistorySignature = "";
  const key = (i) => itemLibraryKey(i) || "";
  // Spliced by name in the prior-history reference; the body reads `shared` at each call.
  function priorOffenses(query) {
    return pricingPriorOffenses(services, key, shared, query);
  }
  const unchangedCorrection = pricingUnchangedCorrection;
  const determined = pricingDetermined;
  function refresh(d) {
    if (!d || !d.draft || d.pendingAmendment || services.isLocked(d)) return;
    services.libraryReview.refresh(d);
    services.snow.prepare(d);
    const current = JSON.stringify(workspace.DOCS.filter((x) => !x.draft).map((x) => [x.id, x.void, x.superseded, x.eventId]));
    if (localHistorySignature && current !== localHistorySignature) loadedAt = 0;
    localHistorySignature = current;
    d.authoringVersion = Math.max(11, d.authoringVersion || 0);
    refreshDraftDepositRequests(services, key, d);
    refreshDraftCitations(services, key, priorOffenses, unchangedCorrection, d);
  }
  const chargeFault = pricingChargeFault;
  async function loadShared(d, force = false) {
    if (!d || d.pendingAmendment || !startup.HELPER?.ok || !workspace.CASEDIR?.helper) return true;
    refreshForSharedHistory(refresh, d);
    if (!force && Date.now() - loadedAt < 15000) {
      refreshForSharedHistory(refresh, d);
      return true;
    }
    if (!busy)
      busy = (async () => {
        try {
          const response = await authFetch("/citations/history", { cache: "no-store" }),
            data = await response.json();
          if (!response.ok || !data.ok || !Array.isArray(data.history)) throw new Error(data.error || "Citation history unavailable");
          shared = data.history;
          loadedAt = Date.now();
          return true;
        } catch {
          return false;
        } finally {
          busy = null;
        }
      })();
    const before = signature(d),
      ok = await busy;
    if (ok) {
      refreshForSharedHistory(refresh, d);
      if (before !== signature(d)) services.toast("Citation history changed. Review the updated offense tiers and deposits before issuance.");
    }
    return ok;
  }
  function ensureShared(d) {
    if (!startup.HELPER?.ok || !workspace.CASEDIR?.helper || Date.now() - loadedAt < 15000 || busy) return;
    const old = loadedAt;
    void loadShared(d).then((ok) => {
      if (ok && loadedAt !== old && editor.state.docId === d.id && d.draft && !d.pendingAmendment) services.renderKeep();
    });
  }
  const signature = (d) => JSON.stringify(Object.entries(d.cits || {}).map(([id, c]) => [id, c.tier, c.base, c.cc, c.amount, c.countedOffenses]));
  const historyFault = (d) =>
    startup.HELPER?.ok &&
    workspace.CASEDIR?.helper &&
    !loadedAt &&
    d?.items.some((i) => i.cite && (ownValue(d.cits, i.id)?.depositMode || "schedule") === "schedule")
      ? "Shared citation history must finish checking. Use Refresh citation history; reconnect if it is unavailable."
      : "";
  const hint = (d, i, c) => citationPricingHint(services, key, d, i, c);
  registerCitationHistoryRefresh(services, loadShared);
  return { refresh, determined, priorOffenses, chargeFault, loadShared, ensureShared, signature, historyFault, hint, unchangedCorrection };
}
