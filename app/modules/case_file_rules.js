// @ts-check
/* Case shape, identity, correction-history and merge rules; no trust, UI or storage decisions. */
import { caseNumberKey } from "../assets/shared.js";
import { byTime, clone, caseDetails, stableJSON, assignOwnData, ownValue } from "./record_values.js";
import { recordCorrectionTypeAllowed } from "./document_rules.js";
/* Identifiers from a file are written straight into HTML attributes and into
   selectors, so anything that is not a plain identifier is refused at the
   door rather than escaped at each of the places it is used. */
export const ID_FIELDS = [
  "id",
  "docId",
  "caseId",
  "reinspId",
  "sourceDocId",
  "fromDocId",
  "fromReinspId",
  "srcItemId",
  "inspectorId",
  "replaces",
  "eventId",
  "itemId",
  "targetId",
  "rootId",
  "baseEventId",
];

export const ID_OK = /^[A-Za-z0-9_-]{1,64}$/;

/** A non-null object, the shape test every check below already uses. @param {unknown} value @returns {value is Record<string, unknown>} */
const isRecord = (value) => !!value && typeof value === "object";
/** An issued snapshot's item list; issued snapshots are checked to carry one before correction history is read.
 * @param {unknown} value @returns {Record<string, unknown>[]} */
const listOf = (value) => (Array.isArray(value) ? value : []);
/** One ordinary property read of a record; undefined from anything else, as reading a missing field of a primitive gives.
 * @param {unknown} value @param {string} key @returns {unknown} */
const field = (value, key) => (isRecord(value) ? value[key] : undefined);

/** @param {Record<string, unknown>} local @param {Record<string, unknown>} remote @param {Record<string, unknown>|null|undefined} base @returns {Record<string, unknown>} */
export function mergeCaseDetails(local, remote, base) {
  const output = caseDetails(remote),
    a = caseDetails(local),
    b = base ? caseDetails(base) : null;
  const keys = new Set(Object.keys(a).concat(Object.keys(output)));
  keys.forEach((key) => {
    if (key === "id") return;
    const localValue = ownValue(a, key),
      remoteValue = ownValue(output, key),
      baseline = ownValue(b, key);
    if (stableJSON(localValue) === stableJSON(remoteValue)) return;
    if (!b)
      throw new Error(
        "Case details differ from the shared copy. Export your local case for review, then remove it from the workspace and reopen the shared case.",
      );
    if (stableJSON(localValue) === stableJSON(baseline)) return;
    if (stableJSON(remoteValue) !== stableJSON(baseline))
      throw new Error("Both copies changed " + key + ". Keep your local case and review the shared copy before saving.");
    if (localValue === undefined) delete output[key];
    else assignOwnData(output, { [key]: clone(localValue) });
  });
  output.id = local.id;
  return output;
}

/** @param {{number?:unknown,address?:string}} k @returns {string|null} */
export function caseFileName(k) {
  if (!caseNumberKey(k.number)) return null;
  return (
    (k.address || "PROPERTY")
      .replace(/[\\/:*?"<>|]/g, "-")
      .replace(/\s+/g, " ")
      .trim() +
    " - " +
    String(k.number)
      .replace(/[\\/:*?"<>|]/g, "-")
      .replace(/\s+/g, " ")
      .trim() +
    ".json"
  );
}

/** @param {unknown} o @param {number} [depth] @returns {boolean} */
export function badIds(o, depth) {
  if (!isRecord(o) || (depth || 0) > 12) return false;
  return Object.keys(o).some((key) => {
    const v = o[key];
    if (typeof v === "string") return ID_FIELDS.indexOf(key) >= 0 && v !== "" && !ID_OK.test(v);
    return badIds(v, (depth || 0) + 1);
  });
}

/** @param {Record<string, unknown>} k */
function caseRecipientFault(k) {
  if (k.ownerAddr !== undefined && (!Array.isArray(k.ownerAddr) || k.ownerAddr.some((x) => typeof x !== "string")))
    return "the owner address is not a list of text lines";
  if (k.emails !== undefined && !Array.isArray(k.emails)) return "email recipients are not a list";
  if (k.ccList !== undefined && !Array.isArray(k.ccList)) return "copy recipients are not a list";
  return "";
}

/** @param {Record<string, unknown>} f */
function caseListsFault(f) {
  if (f.inspectors !== undefined && !Array.isArray(f.inspectors)) return "the inspector list is not a list";
  if ((f.inspectors || []).some((i) => !i || typeof i !== "object" || !String(i.id || "").trim())) return "an inspector record is incomplete";
  if (f.events !== undefined && !Array.isArray(f.events)) return "the event list is not a list";
  return "";
}

/** @param {Record<string, unknown>} p @param {string} at */
function issuedSnapshotFault(p, at) {
  if (!p.snapshot || !isRecord(p.snapshot)) return "an issued document carries no snapshot" + at;
  if (!Array.isArray(p.snapshot.items)) return "an issued document has no item list" + at;
  if (!p.snapshot.id || !p.snapshot.caseId) return "an issued document has no identity" + at;
  if (p.snapshot.items.some(invalidSnapshotItem)) return "an item has an invalid identity or ordinance list" + at;
  if (invalidFrozenAddress(p.snapshot)) return "a frozen mailing address is invalid" + at;
  return "";
}

/** @param {unknown} it */
const invalidSnapshotItem = (it) => !it || !isRecord(it) || !it.id || !Array.isArray(it.sections) || it.sections.some((x) => typeof x !== "string");
/** @param {Record<string, unknown>} snapshot */
const invalidFrozenAddress = (snapshot) =>
  snapshot.frozen &&
  field(snapshot.frozen, "case") &&
  field(field(snapshot.frozen, "case"), "ownerAddr") !== undefined &&
  !Array.isArray(field(field(snapshot.frozen, "case"), "ownerAddr"));

// A record with an id not seen before; the id is recorded as seen here, before any later check.
/** @param {unknown} e @param {Record<string, number>} seen @param {string} at */
function eventIdentityFault(e, seen, at) {
  if (!e || !isRecord(e)) return "an event is not a record" + at;
  if (!String(e.id || "").trim()) return "an event has no id" + at;
  if (seen[String(e.id)]) return "two events share an id" + at;
  seen[String(e.id)] = 1;
  return "";
}

/** @param {Record<string, unknown>} e @param {string} at */
function eventShapeFault(e, at) {
  if (!String(e.at || "").trim() || isNaN(Reflect.construct(Date, [e.at]).getTime())) return "an event has no usable date" + at;
  if (!String(e.type || "").trim()) return "an event has no type" + at;
  if (e.payload !== undefined && (!e.payload || typeof e.payload !== "object")) return "an event payload is not a record" + at;
  return "";
}

/** @param {Record<string, unknown>} e @param {string} at */
function eventPayloadFault(e, at) {
  const payload = e.payload;
  const p = isRecord(payload) ? payload : {};
  if (/\.issued$/.test(String(e.type))) {
    const fault = issuedSnapshotFault(p, at);
    if (fault) return fault;
  }
  if (e.type === "reinspection.recorded" && (!p.reinspection || typeof p.reinspection !== "object")) return "a reinspection carries no record" + at;
  return "";
}

/** @param {unknown} e @param {Record<string, number>} seen @param {string} at */
function caseEventFault(e, seen, at) {
  const identity = eventIdentityFault(e, seen, at);
  if (identity || !isRecord(e)) return identity;
  return eventShapeFault(e, at) || eventPayloadFault(e, at);
}

/** @param {unknown} value */
function caseIdentityFieldFault(value) {
  if (!value) return "the case has no number";
  if (typeof value !== "string") return "the case identity and number must be text";
  return value.trim() ? "" : "the case has no number";
}

// Read each identity once, in the original refusal order, before the recipients.
/** @param {unknown} k */
function caseRecordFault(k) {
  if (!k || !isRecord(k)) return "it carries no case";
  return caseIdentityFieldFault(k.id) || caseIdentityFieldFault(k.number) || caseRecipientFault(k);
}

// The first fault among the events, in file order.
/** @param {Record<string, unknown>} f */
function caseEventsFault(f) {
  const seen = Object.create(null);
  const events = f.events;
  const evs = Array.isArray(events) ? events : [];
  for (let n = 0; n < evs.length; n++) {
    const e = evs[n],
      at = " (event " + (n + 1) + " of " + evs.length + ")";
    const fault = caseEventFault(e, seen, at);
    if (fault) return fault;
  }
  return "";
}

/** @param {unknown} f @returns {string} */
export function caseFileFault(f) {
  if (!f || !isRecord(f)) return "it is not a record";
  if (f.format !== "madison-case-file") return "it is not a Madison case file";
  const caseFault = caseRecordFault(f["case"]);
  if (caseFault) return caseFault;
  const listsFault = caseListsFault(f);
  if (listsFault) return listsFault;
  const eventsFault = caseEventsFault(f);
  if (eventsFault) return eventsFault;
  if (badIds(f)) return "it carries an identifier the program cannot use";
  const events = f.events;
  return correctionHistoryFault(Array.isArray(events) ? events : []);
}

// A correction must replace the current, unchanged version with a reason, a revision link, an allowed type and the
// same item identities.
/** @param {Map<unknown, Record<string, unknown>>} docs @param {Set<unknown>} changed @param {Record<string, unknown>} p */
function correctionEventFault(docs, changed, p) {
  const old = docs.get(p.replaces);
  if (!old || old.eventId !== p.baseEventId || changed.has(p.replaces))
    return "Conflicting corrections: keep both drafts for review and reopen the current shared case";
  if (!String(p.reason || "").trim() || !field(p.snapshot, "revision")) return "A correction is missing its reason or revision link";
  if (
    !recordCorrectionTypeAllowed(old, field(p.snapshot, "type")) ||
    stableJSON(listOf(old.items).map((i) => [i.id, i.no])) !== stableJSON(listOf(field(p.snapshot, "items")).map((i) => [i.id, i.no]))
  )
    return "A correction changed the document type or item identities";
  return "";
}

/** @param {{at:string,id:string,type?:unknown,payload?:unknown}[]} events @returns {string} */
export function correctionHistoryFault(events) {
  /** @type {Map<unknown, Record<string, unknown>>} */
  const docs = new Map(),
    changed = new Set();
  for (const ev of events.slice().sort(byTime)) {
    const payload = ev.payload;
    const p = isRecord(payload) ? payload : {};
    if (/\.issued$/.test(String(ev.type)) && p.snapshot) {
      if (docs.has(field(p.snapshot, "id"))) return "Two issued records share a document identity";
      if (ev.type === "correction.issued") {
        const fault = correctionEventFault(docs, changed, p);
        if (fault) return fault;
        changed.add(p.replaces);
      }
      docs.set(field(p.snapshot, "id"), assignOwnData({}, isRecord(p.snapshot) ? p.snapshot : null, { eventId: ev.id }));
    }
  }
  return "";
}

/** @param {{number?:unknown}} k */
export const summaryName = (k) => caseNumberKey(k.number) + ".json";
