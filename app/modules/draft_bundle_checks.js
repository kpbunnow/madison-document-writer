// @ts-check
/* Shape checks for the unfinished work this device keeps (the "drafts" entry in the device database). Restoring
   applies the bundle in several steps, so every part that will be applied is checked first: a damaged bundle is refused
   whole and kept, instead of replacing some work and then failing. Absent parts keep their existing meaning (a bundle
   without cases restores only the working context), and record content stays open: these checks cover only what
   restoring reads. Retained integrity records are opaque here; the record-integrity owner verifies them. */

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const hasId = (value) => isRecord(value) && typeof value.id === "string" && !!value.id.trim();

/** @param {unknown} value */
const optionalRecord = (value) => !value || isRecord(value);

/** Citation maps are nullable dictionaries, including plain objects from another realm.
 * @param {unknown} value */
const draftMapRestorable = (value) => value == null || (isRecord(value) && Object.prototype.toString.call(value) === "[object Object]");

/** @param {unknown} value */
const draftRestoreScalar = (value) => value == null || ["string", "number", "boolean"].includes(typeof value);

/** @param {unknown} value */
const draftItemRestorable = (value) => isRecord(value) && draftRestoreScalar(value.id);

/** @param {unknown} value */
const draftRecordRestorable = (value) =>
  hasId(value) &&
  draftMapRestorable(value.cits) &&
  draftMapRestorable(value.depositRequests) &&
  (value.items == null || (Array.isArray(value.items) && value.items.every(draftItemRestorable)));

/** @param {unknown} list */
const recordsWithIds = (list) => !list || (Array.isArray(list) && list.every(draftRecordRestorable));

/** Only entries with an identity are restored; their keys and times must be safe to index/compare.
 * @param {unknown} value */
const draftHistoryRestorable = (value) => !isRecord(value) || !value.id || (draftRestoreScalar(value.id) && draftRestoreScalar(value.at));

/** @param {unknown} list */
const draftHistoryList = (list) => !list || (Array.isArray(list) && list.every(draftHistoryRestorable));

/** @param {unknown} work */
function workValid(work) {
  return isRecord(work) && optionalRecord(work.entry) && optionalRecord(work.recordForms) && (work.walk == null || isRecord(work.walk));
}

/** @param {unknown} checkpoint */
function checkpointValid(checkpoint) {
  if (checkpoint === null) return true;
  if (!isRecord(checkpoint) || !isRecord(checkpoint.case)) return false;
  const events = checkpoint.events;
  return events === undefined || (Array.isArray(events) && events.every((id) => typeof id === "string"));
}

/** @param {Record<string, unknown>} b @returns {string} */
function contextFault(b) {
  if (b.work && !workValid(b.work)) return "a damaged working context";
  if (b.recordAttempts && !(isRecord(b.recordAttempts) && Object.values(b.recordAttempts).every(isRecord))) return "damaged record attempts";
  const checkpoints = b.checkpoints;
  if (checkpoints && typeof checkpoints === "object" && !(isRecord(checkpoints) && Object.values(checkpoints).every(checkpointValid)))
    return "damaged save checkpoints";
  return "";
}

/** @param {Record<string, unknown>} b @returns {string} */
function recordsFault(b) {
  const events = b.events;
  if (events && !(isRecord(events) && Object.values(events).every(draftHistoryList))) return "a damaged case history";
  if (!recordsWithIds(b.docs)) return "a damaged document draft";
  if (!recordsWithIds(b.reinsp)) return "a damaged reinspection draft";
  return "";
}

/** What is wrong with a stored draft bundle, as a phrase ("" when every part restoring applies has a usable shape).
 * A value that is not a record holds nothing restorable and is left to the existing behavior (ignored).
 * @param {unknown} b @returns {string} */
export function draftBundleFault(b) {
  if (!isRecord(b)) return "";
  if (Array.isArray(b.cases) && !b.cases.every(hasId)) return "an invalid case identifier";
  const context = contextFault(b);
  if (context || !Array.isArray(b.cases)) return context;
  return recordsFault(b);
}
