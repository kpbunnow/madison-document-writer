// Event replay for the case projection: issued documents, visits, corrections and voids applied in order.
import { assignOwnData, clone } from "./record_values.js";

/* Replay phases. The Python helper mirrors these (replay_issued, apply_correction, patch_visit, ...); change them together. */
export function patchVisit(state, ev, patch) {
  const r = state.reins.find((x) => x.id === patch.id);
  if (!r) return;
  r.date = patch.date;
  r.time = patch.time;
  r.results = assignOwnData({}, r.results, clone(patch.results));
  r.amendedAt = ev.at;
  r.amendedBy = ev.by;
}

export function applyCorrection(state, ev, p, d) {
  const old = state.docs.find((x) => x.id === p.replaces);
  if (old) {
    old.superseded = { at: ev.at, by: ev.by, replacedBy: d.id, reason: p.reason };
    if (old.void) old.void.replacedBy = d.id;
  }
  d.revision = assignOwnData({}, d.revision, { at: ev.at, by: ev.by });
  if (p.visitCorrection) patchVisit(state, ev, p.visitCorrection);
}

export function replayIssued(state, ev, p) {
  const d = clone(p.snapshot);
  d.status = "Final";
  d.issuedAt = ev.at;
  d.issuedBy = ev.by;
  d.eventId = ev.id;
  if (p.replaces) d.replaces = p.replaces;
  if (ev.type === "correction.issued") applyCorrection(state, ev, p, d);
  state.docs.push(d);
}

export function replayVisit(state, ev, p) {
  const r = clone(p.reinspection);
  r.recordedAt = ev.at;
  r.eventId = ev.id;
  state.reins.push(r);
}

/* Events that annotate an already replayed document; an unknown document or kind changes nothing. */
export const DOCUMENT_EVENTS = {
  "document.served": (d, ev, p) => {
    d.serviceRecords = d.serviceRecords || [];
    d.serviceRecords.push({ ...clone(p), id: ev.id, at: ev.at, by: ev.by });
  },
  "document.annotated": (d, ev, p) => {
    d.annotations = d.annotations || [];
    d.annotations.push({ at: ev.at, by: ev.by, text: p.text });
  },
  "document.reconciled": (d, ev, p) => {
    d.reconciliation = { at: ev.at, by: ev.by, reference: p.reference };
  },
  "document.recorded": (d, ev, p) => {
    d.accelaAt = ev.at;
    d.accelaRef = p.reference || "";
  },
  "document.filed": (d, ev, p) => {
    d.filedAt = ev.at;
    d.filedRef = p.reference || "";
    d.filedArtifact = p.sha256 && p.filename ? { filename: p.filename, sha256: p.sha256 } : null;
  },
};

export function replayDocumentEvent(state, ev, p) {
  if (typeof ev.type !== "string" || !Object.hasOwn(DOCUMENT_EVENTS, ev.type)) return;
  const d = state.docs.find((x) => x.id === p.docId);
  if (d) DOCUMENT_EVENTS[ev.type](d, ev, p);
}

export function replayEvent(state, ev) {
  const p = ev.payload || {};
  if (/\.issued$/.test(ev.type) && p.snapshot) replayIssued(state, ev, p);
  else if (ev.type === "reinspection.recorded" && p.reinspection) replayVisit(state, ev, p);
  else if (ev.type === "document.voided") state.voided[p.docId] = { reason: p.reason || "", at: ev.at, by: ev.by, replacedBy: p.replacedBy || "" };
  else replayDocumentEvent(state, ev, p);
}

export function linkVoids(docs, voided) {
  docs.forEach((d) => {
    if (voided[d.id]) {
      d.void = voided[d.id];
    }
  });
  docs.forEach((d) => {
    const rep = docs.find((x) => x.replaces === d.id);
    if (rep && d.void && !d.void.replacedBy) d.void.replacedBy = rep.id;
  });
}
