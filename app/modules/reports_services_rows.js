// Report case rows: identity, progress, coordinates, parcels, linked records and summary rows.
import { ReportsState } from "./state.js";
import { SUMMARY_VERSION, normParcel } from "../assets/shared.js";

export function mergeParcelLookup(services, lk) {
  Object.assign(ReportsState.S.parcels, lk.parcels || {});
  ReportsState.S.parcelMissing = services.uniq(ReportsState.S.parcelMissing.filter((k) => !(lk.parcels || {})[k]).concat(lk.missing || []));
  if (!lk.ok) ReportsState.S.parcelNote = lk.error || "the parcel lookup did not complete";
}

export function reportCaseIdentity(k, pk) {
  return {
    caseType: k.caseType || "",
    number: String(k.number || ""),
    address: k.address || "",
    parcel: k.parcel || "",
    parcelKey: pk,
    zip: k.zip || "",
    description: k.description || "",
  };
}

export function reportCaseProgress(k) {
  return {
    inspector: k.inspector || k.inspectorId || "",
    opened: k.opened || "",
    noticeIssued: k.noticeIssued || "",
    status: k.status || "",
    noticeActive: k.noticeActive !== false,
    closedOn: k.closedOn || "",
    owner: k.owner || "",
    ownerAddr: k.ownerAddr || [],
  };
}

export function reportCaseFields(k, pk) {
  return { ...reportCaseIdentity(k, pk), ...reportCaseProgress(k) };
}

export function reportCoordinateFields(now) {
  return {
    lat: now && now.lat != null ? now.lat : null,
    lon: now && now.lon != null ? now.lon : null,
    located: !!(now && Number.isFinite(now.lat) && Number.isFinite(now.lon) && Math.abs(now.lat) <= 90 && Math.abs(now.lon) <= 180),
  };
}

export function reportParcelFields(now, at, pk) {
  return {
    alderNow: now && now.alder != null ? String(now.alder) : "",
    alderAtOpen: at && at.alder != null ? String(at.alder) : "",
    building: now && now.building != null ? String(now.building) : "",
    ...reportCoordinateFields(now),
    looked: !!now || (!!pk && ReportsState.S.parcelMissing.indexOf(pk) >= 0),
  };
}

export function linkReportRecords(s, c, ownerKey, reportOrdinance) {
  c.violations = (s.violations || []).map((v) =>
    Object.assign({}, v, {
      c: c,
      sections: (v.sections || []).map(reportOrdinance),
      // As-of reports replace current fields with a retained historical version.
      // Normalize those copies too, without rewriting the verified summary.
      ...(Array.isArray(v.history)
        ? { history: v.history.map((h) => ({ ...h, ...(Array.isArray(h.sections) ? { sections: h.sections.map(reportOrdinance) } : {}) })) }
        : {}),
    }),
  );
  c.citations = (s.citations || []).map((x) => Object.assign({}, x, { c: c, ordinance: reportOrdinance(x.ordinance) }));
  c.referrals = (s.referrals || []).map((x) => Object.assign({}, x, { c: c, ownerKey: ownerKey(x.ownerAddr) }));
  c.visits = s.visits || [];
  c.documents = s.documents || [];
}

export const summaryOutdated = (s) => (s.summaryVersion ?? s.version ?? 0) < SUMMARY_VERSION;

// The district when the case opened: the parcel as last seen on or before that date; later observations cannot
// establish earlier boundaries.
export function parcelAtOpen(services, hist, k) {
  let at = null;
  hist.forEach((h) => {
    if (services.validISO(h.fetched) && h.fetched <= String(k.opened || "")) at = h;
  });
  return at;
}

// A located case without a recorded ZIP takes the ZIP area it falls in.
export function fillReportZip(services, c, { zipFC, zipField, polyHas }) {
  if (!c.zip && zipField && c.located) {
    const f = (zipFC.features || []).find((ft) => polyHas(ft.geometry, c.lon, c.lat));
    if (f) c.zip = services.areaIdOf(f, zipField);
  }
}

export function appendReportSummary({ s, services, parcels, zipFC, zipField, cases, versionStale, ownerKey, polyHas, reportOrdinance }) {
  const k = s["case"] || {};
  if (summaryOutdated(s)) {
    versionStale.push(k.number || "?");
    return;
  }
  const pk = normParcel(k.parcel),
    hist = (parcels[pk] && parcels[pk].history) || [];
  const now = hist[hist.length - 1] || null;
  const at = parcelAtOpen(services, hist, k);
  const c = {
    ...reportCaseFields(k, pk),
    integrity: s.integrity || { label: "Shared integrity not checked" },
    ownerKey: k.ownerAddressKey || ownerKey(k.ownerAddr),
    ...reportParcelFields(now, at, pk),
    summary: s,
  };
  fillReportZip(services, c, { zipFC, zipField, polyHas });
  linkReportRecords(s, c, ownerKey, reportOrdinance);
  cases.push(c);
}
