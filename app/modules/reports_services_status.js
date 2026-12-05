// Report status at a date: ordinance and area ordering, notice and restriction status, and open violations.
import { ReportsState } from "./state.js";

/* Named lazy dependencies keep this owner independent of Reports startup. */
/* The status a document type gives a case when no later fact overrides it; No Occupancy keeps the case's own status. */
export const STATUS_AT_DATE = {
  notice: "Notice",
  extension: "Extension",
  reinspectionNotice: "Reinspection",
  citation: "Cited",
  referral: "Referred",
  referralUpdate: "Referred",
  compliance: "Closed",
  bestInterestExtension: "Best Interest Extension",
  vacancyExtension: "Vacancy Extension",
  summaryAbatement: "Summary Abatement",
  nonSummaryAbatement: "Non-Summary Abatement",
};

export function ordSort(a, b) {
  const pa = String(a).match(/\d+|\D+/g) || [],
    pb = String(b).match(/\d+|\D+/g) || [];
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || "",
      y = pb[i] || "";
    if (x === y) continue;
    if (/^\d/.test(x) && /^\d/.test(y)) return +x - +y;
    return x < y ? -1 : 1;
  }
  return 0;
}

export function areaKey(c, F) {
  F = F || ReportsState.S.F;
  if (F.areaType === "zip") return c.zip || "";
  return F.boundary === "atOpen" ? c.alderAtOpen : c.alderNow;
}

export function areaSort(a, b) {
  if (!a) return 1;
  if (!b) return -1;
  return /^\d+$/.test(a) && /^\d+$/.test(b) ? +a - +b : a < b ? -1 : 1;
}

export function versionAt(v, date) {
  const from = v.effectiveFrom || v.issued || "",
    to = v.effectiveTo || v.voidAt || "";
  return !!from && from <= date && (!to || date < to) && (!v.void || !!v.voidAt);
}

export function noticeAt(c, date) {
  return c.documents.length ? c.documents.some((d) => d.type === "notice" && versionAt(d, date)) : !!c.noticeIssued && c.noticeIssued <= date;
}

// A summary without its documents: closed as of its closing date; a later-closed case was still at its notice.
export function legacyStatusAt(c, date) {
  if (c.closedOn && c.closedOn <= date) return "Closed";
  return c.status === "Closed" ? "Notice" : c.status;
}

// An occupancy restriction in force on the day: issued and not yet released by then.
export function restrictedAt(docs) {
  const restrictions = docs.filter((d) => d.type === "noOccupancy" && d.special?.mode !== "release"),
    releases = new Set(docs.filter((d) => d.type === "noOccupancy" && d.special?.mode === "release").map((d) => d.special.releases));
  return restrictions.some((d) => !releases.has(d.id));
}

export function statusAt(c, date) {
  if (!c.documents.length) return legacyStatusAt(c, date);
  const docs = c.documents.filter((d) => versionAt(d, date)),
    last = docs[docs.length - 1];
  if (!last) return "Not issued";
  if (c.caseType === "snow-10.28") return "Cited – snow";
  if (restrictedAt(docs)) return "Occupancy restricted";
  if (last.allWithdrawn) return "Withdrawn";
  if (docs.some((d) => d.type === "compliance") || last.citationOnlyClosed) return "Closed";
  if (docs.some((d) => d.type === "referral")) return "Referred";
  return { ...STATUS_AT_DATE, noOccupancy: c.status }[last.type] || last.type;
}

export function violationAt(v, date) {
  if (!Array.isArray(v.history) || !v.history.length) return v;
  const history = v.history.filter((h) => versionAt(h, date)),
    latest = history[history.length - 1];
  return latest
    ? Object.assign({}, v, latest, {
        type: latest.key || v.type,
        typeLabel: latest.label || v.typeLabel,
        ...(v.citationClosedOn ? { citationClosedOn: latest.citationClosedOn || "" } : {}),
      })
    : null;
}

export function scopedViolOpenAt(services, v, date) {
  const latest = violationAt(v, date);
  return (
    !!latest &&
    !latest.withdrawn &&
    (!latest.citationClosedOn || latest.citationClosedOn > date) &&
    (!latest.done || (services.validISO(latest.doneOn) && latest.doneOn > date))
  );
}

export function groupBy(list, fn) {
  const m = new Map();
  list.forEach((x) => {
    const k = fn(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  });
  return m;
}
