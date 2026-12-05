// Report rows for the case projection: citations, restrictions, extensions, snow inspections, visits, documents, corrections and referrals.
import { issuedDay, issuedBy, starts, ends } from "./case_projection_dates.js";
import { moneyNum } from "./presentation_format.js";
import { addDays } from "./calendar.js";
import { isSnowDocument } from "./record_sources.js";
import { clone } from "./record_values.js";
import { DOC_TYPES } from "./document_types.js";
import { citationOnlyClosed } from "./citation_disposition.js";
import { recordDay } from "../assets/shared.js";

export function citationRow(d, it, c, nameOf) {
  return {
    num: c.num,
    no: String(it.no || ""),
    ordinance: c.ord || (it.sections || [])[0] || "",
    desc: c.desc || "",
    issued: issuedDay(d),
    courtDate: c.courtDate || "",
    amount: moneyNum(c.amount),
    tier: c.tier || "",
    overrideBasis: c.overrideBasis || null,
    caseType: d.caseType || d.frozen?.case?.caseType || "",
    by: issuedBy(d, nameOf),
  };
}

export function citationRows(live, nameOf) {
  const citations = [],
    seen = Object.create(null);
  live
    .filter((d) => d.type === "citation")
    .forEach((d) =>
      d.items.forEach((it) => {
        const c = (d.cits || {})[it.id];
        if (it.withdrawn || !it.cite || !c || !c.num || seen[c.num]) return;
        seen[c.num] = 1;
        citations.push(citationRow(d, it, c, nameOf));
      }),
    );
  return citations;
}

export const restrictionRows = (restrictions) =>
  restrictions.map((d) => ({
    id: d.id,
    scope: d.special.scope,
    unit: d.special.unit || "",
    effective: d.special.effective,
    posting: d.special.posting,
    conditions: d.special.releaseConditions,
  }));

export const conditionalExtensionRows = (live) =>
  live
    .filter((d) => d.type === "vacancyExtension")
    .map((d) => ({
      id: d.id,
      reviewDate: d.special.reviewDate,
      contactBy: d.special.reviewDate ? addDays(d.special.reviewDate, -7) : "",
      expiryDate: d.special.expiryMode === "fixed" ? d.special.expiryDate || "" : "",
      affected: d.special.affected || [],
    }));

export const snowInspectionRows = (live, cases, nameOf) =>
  live
    .filter((d) => isSnowDocument(d, cases))
    .map((d) => ({
      id: d.snowInspectionId,
      docId: d.id,
      date: d.inspDate,
      time: d.inspTime,
      inspector: d.frozen?.inspector?.name || nameOf(d.issuedBy),
      snow: clone(d.snow),
      citationNumber: Object.values(d.cits || {})[0]?.num || "",
    }));

export const visitRows = (visits, noOf, nameOf) =>
  visits.map((r) => ({
    date: r.date || "",
    purpose: r.purpose || "violation",
    inspector: r.inspector?.name || nameOf(r.inspectorId),
    results: Object.keys(r.results || {})
      .filter((id) => (r.results[id] || {}).oc && !(r.results[id] || {}).carried)
      .map((id) => ({ no: noOf[r.sourceDocId + ":" + id] || "", oc: r.results[id].oc })),
  }));

export const documentRows = (docs, nameOf) =>
  docs.map((d) => ({
    special: d.special ? clone(d.special) : null,
    serviceRecords: d.serviceRecords || [],
    id: d.id,
    type: d.type,
    label: (DOC_TYPES.find((x) => x.id === d.type) || {}).label || d.type,
    issued: issuedDay(d),
    effectiveFrom: starts(d),
    effectiveTo: ends(d),
    recordedAt: d.issuedAt,
    allWithdrawn: d.items.length > 0 && d.items.every((i) => i.withdrawn),
    ...(citationOnlyClosed({ ...d, void: false, superseded: false }) ? { citationOnlyClosed: true } : {}),
    revision: d.revision || null,
    superseded: !!d.superseded,
    voidAt: d.void ? recordDay(d.void.at) : "",
    annotations: d.annotations || [],
    reconciliation: d.reconciliation || null,
    by: issuedBy(d, nameOf),
    void: !!d.void,
    voidReason: d.void ? d.void.reason || "" : "",
    replaces: d.replaces || "",
    accelaAt: d.accelaAt || "",
    accelaRef: d.accelaRef || "",
  }));

export const correctionRows = (f, nameOf) =>
  (f.events || [])
    .filter((e) => e.type === "correction.issued")
    .map((e) => ({
      at: e.at,
      by: nameOf(e.by),
      docId: e.payload.docId,
      replaces: e.payload.replaces,
      reason: e.payload.reason,
      changes: clone(e.payload.changes || []),
      caseChanges: clone(e.payload.caseChanges || {}),
    }));

export const referralRows = (live, k, nameOf) =>
  live
    .filter((d) => d.type === "referral")
    .map((d) => {
      const pc = (d.frozen && d.frozen.case) || k;
      return {
        id: d.id,
        issued: issuedDay(d),
        by: issuedBy(d, nameOf),
        owner: pc.owner || "",
        ownerAddr: (pc.ownerAddr || []).slice(),
      };
    });
