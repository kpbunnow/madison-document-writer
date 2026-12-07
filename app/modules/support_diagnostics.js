// @ts-check
/* What "Copy diagnostics" may contain. Every field is on this allowlist and bounded. Case content, case file names,
   recipient names and addresses, document text, filesystem paths, error text, tokens and secrets are never read
   here, so they cannot be copied. The text stays on this computer until a person pastes it somewhere. */

const MAX_COUNT = 9999,
  MAX_TEXT = 200;

/** @param {unknown} n @returns {number|null} */
const count = (n) => (typeof n === "number" && Number.isInteger(n) && n >= 0 ? Math.min(n, MAX_COUNT) : null);

/** A byte size, up to 1 GB. @param {unknown} n @returns {number|null} */
const bytes = (n) => (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 1e9 ? n : null);

/** @param {unknown} value @returns {string} */
const text = (value) => String(value ?? "").slice(0, MAX_TEXT);

/** A timestamp the program wrote, or "" for anything else. @param {unknown} value */
const timestamp = (value) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/.test(value) ? value : "");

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
    checks: Object.fromEntries(checks.map(([label, value]) => [text(label), text(value)])),
    work: {
      sharedSavesWaiting: count(pending.length),
      recordActionsAwaitingConfirmation: count(docs.filter((d) => !!d.pendingAmendment).length),
      pdfOutbox: count(helper.outbox),
      lastSharedSave: lastWrite
        ? { result: lastWrite.ok === true ? "saved" : "not saved or not confirmed", at: timestamp(lastWrite.at), bytes: bytes(lastWrite.bytes) }
        : "none this session",
    },
  };
}
