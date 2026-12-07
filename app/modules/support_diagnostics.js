// @ts-check
/* What "Copy diagnostics" may contain. Payload fields containing case content, file names, document text or secrets
   are not read. Copied checks use fixed labels and approved statuses; free-form check text is excluded.
   The text stays on this computer until a person pastes it somewhere. */

const MAX_COUNT = 9999,
  MAX_TEXT = 200;

/** @param {unknown} n @returns {number|null} */
const count = (n) => (typeof n === "number" && Number.isInteger(n) && n >= 0 ? Math.min(n, MAX_COUNT) : null);

/** The retained writer records JavaScript string length, not UTF-8 request bytes. @param {unknown} n @returns {number|null} */
const textUnits = (n) => (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 1e9 ? n : null);

/** @param {unknown} value @returns {string} */
const text = (value) => String(value ?? "").slice(0, MAX_TEXT);

/** A timestamp the program wrote, or "" for anything else. @param {unknown} value */
const timestamp = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
  Number.isFinite(Date.parse(value))
    ? value
    : "";

const AVAILABILITY = ["Available", "Unavailable", "Not tested"];
/** The on-screen anchor reason can come from a shared file. Copy approved statuses, never free-form reasons.
 * @type {Record<string, readonly string[]>} */
const CHECK_VALUES = {
  "External integrity anchor": [
    "Not configured",
    "Migration registry is damaged; contact an administrator",
    "WARNING: no external anchor configured; the migration registry is on the same share. IT must choose a protected destination",
    "Anchoring needs administrator review",
    "Integrity anchoring needs administrator review; protected evidence was preserved",
    "IT-controlled anchor folder is not configured or available",
    "Configured and reachable",
    "Configured destination unavailable or invalid; not externally anchored",
  ],
  "Local address parser": ["Available", "address parser unavailable; R19 fallback"],
  "Shared folder reachable": AVAILABILITY,
  "Share and case folder writable": AVAILABILITY,
  "Chrome / Edge PDF renderer": AVAILABILITY,
  "Outlook draft handoff": AVAILABILITY,
  "Case lookup configuration": AVAILABILITY,
  "Case lookup Windows support": AVAILABILITY,
  "Report server connection": AVAILABILITY,
  "Catalog manifest": AVAILABILITY,
  "Program/helper versions": ["Match", "Mismatch or helper unavailable"],
  "Checked at": [],
};

/** @param {[string, unknown][]} checks */
function safeChecks(checks) {
  return Object.fromEntries(
    checks
      .filter(([label]) => Object.hasOwn(CHECK_VALUES, label))
      .map(([label, value]) => [
        label,
        label === "Checked at"
          ? timestamp(value) || "Unavailable"
          : typeof value === "string" && CHECK_VALUES[label].includes(value)
            ? value
            : "Not confirmed",
      ]),
  );
}

/** Browser family and major version only; the rest of the user-agent string is left out. @param {unknown} userAgent */
export function browserFamily(userAgent) {
  const agent = String(userAgent ?? ""),
    edge = /\bEdg\/(\d{1,4})\./.exec(agent),
    chrome = /\bChrome\/(\d{1,4})\./.exec(agent);
  return edge ? "Edge " + edge[1] : chrome ? "Chrome " + chrome[1] : "Other";
}

/**
 * @param {{build:unknown, helper:Record<string, unknown>, checks:[string, unknown][], userAgent:unknown,
 *   pending:unknown[], docs:{pendingAmendment?:unknown}[], lastWrite:{ok?:unknown, at?:unknown, bytes?:unknown}|null|undefined}} input
 */
export function supportDiagnostics({ build, helper, checks, userAgent, pending, docs, lastWrite }) {
  return {
    program: text(build),
    helper: typeof helper.version === "string" ? text(helper.version) : "Unavailable",
    browser: browserFamily(userAgent),
    checks: safeChecks(checks),
    work: {
      sharedSavesWaiting: count(pending.length),
      recordActionsAwaitingConfirmation: count(docs.filter((d) => !!d.pendingAmendment).length),
      pdfOutbox: count(helper.outbox),
      lastSharedSave: lastWrite
        ? {
            result: lastWrite.ok === true ? "saved" : "not saved or not confirmed",
            at: timestamp(lastWrite.at),
            textUnits: textUnits(lastWrite.bytes),
          }
        : "none this session",
    },
  };
}
