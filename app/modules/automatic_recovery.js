// @ts-check
/// <reference path="./build_flags.d.ts" />
import { startupState as startup } from "./startup_state.js";
import { workspaceState as workspace } from "./workspace_state.js";
import { editorState as editor } from "./editor_state.js";
import { recoveryState as recovery } from "./recovery_state.js";
import { stableJSON, clone, ownValue, assignOwnData } from "./record_values.js";
import { checkpointFor, doc, eventsFor, kase } from "./writer_queries.js";
import { nowISO } from "./calendar.js";
import { BUILD } from "./data/build_identity.js";

// Automatic recovery identity/snapshots/write scheduling; browser storage, timers and helper/UI stay supplied.

/** @typedef {import("./state.js").RecoveryBackup} RecoveryBackup */
/** @typedef {import("./state.js").RecoveryJob} RecoveryJob */
/**
 * @typedef {{
 *   localStorage: Pick<Storage, "getItem" | "setItem">,
 *   RECOVERY_WORKSPACE_KEY: string,
 *   RECOVERY_CASE_KEYS: string,
 *   RECOVERY_WORKSPACE: string | null,
 *   rnd12: () => string,
 *   draftBundle: () => Pick<import("./state.js").DraftBundle, "integrityRecords" | "docs" | "reinsp" | "seq">,
 *   helperJSON: (url: string, body: RecoveryJob) => Promise<unknown>,
 *   setTimeout: (run: () => void, ms: number) => ReturnType<typeof setTimeout>,
 *   clearTimeout: (timer: ReturnType<typeof setTimeout> | null) => void,
 *   renderRecoveryStatus: () => void,
 * }} AutomaticRecoveryServices
 */

/** @param {unknown} error */
const failureText = (error) => (error instanceof Error ? error.message : String(error));

// This browser profile's recovery workspace identity, created once; null when local storage is unavailable.
/** @param {AutomaticRecoveryServices} services @returns {string | null} */
function autoRecoveryWorkspace(services) {
  try {
    let id = services.localStorage.getItem(services.RECOVERY_WORKSPACE_KEY);
    if (!/^[a-f0-9]{32}$/.test(id || "")) {
      id = services.rnd12() + services.rnd12();
      services.localStorage.setItem(services.RECOVERY_WORKSPACE_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

// A stable random backup identity per case, kept in this browser profile.
/** @param {AutomaticRecoveryServices} services @param {string} cid @returns {string | null} */
function autoRecoveryCaseKey(services, cid) {
  try {
    const map = JSON.parse(services.localStorage.getItem(services.RECOVERY_CASE_KEYS) || "{}");
    const stored = ownValue(map, cid);
    if (typeof stored !== "string" || !/^[a-f0-9]{32}$/.test(stored)) {
      assignOwnData(map, { [cid]: services.rnd12() + services.rnd12() });
      services.localStorage.setItem(services.RECOVERY_CASE_KEYS, JSON.stringify(map));
    }
    const key = ownValue(map, cid);
    return typeof key === "string" ? key : null;
  } catch {
    return null;
  }
}

// What a case backup holds, as listed in the recovery dialog.
/** @param {string} cid @returns {string[]} */
function autoRecoveryIncluded(cid) {
  const ds = workspace.DOCS.filter((d) => d.draft && d.caseId === cid),
    rs = workspace.REINSP.filter((r) => r.draft && r.caseId === cid);
  const acts = Object.values(editor.RECORD_ATTEMPTS).filter((x) => x.cid === cid);
  const pending = workspace.PENDING.filter((p) => p.cid === cid);
  const forms = Object.keys(editor.WORK.recordForms || {}).filter((id) => workspace.DOCS.some((d) => d.id === id.split(":")[0] && d.caseId === cid));
  return [
    ...(ds.length ? [ds.length + " document draft(s)"] : []),
    ...(rs.length ? [rs.length + " worksheet(s)"] : []),
    ...(forms.length ? [forms.length + " record form(s)"] : []),
    ...(acts.length ? [acts.length + " pending correction/record action(s)"] : []),
    ...(pending.length ? [pending.length + " held shared operation(s)"] : []),
  ];
}

// One case's unfinished work, with its history and integrity records, as a recovery backup.
/** @param {AutomaticRecoveryServices} services @param {string} cid @param {string} key @returns {RecoveryBackup} */
function autoRecoverySnapshot(services, cid, key) {
  const k = kase(cid),
    b = services.draftBundle();
  return {
    format: "madison-draft-recovery",
    version: 1,
    build: BUILD,
    workspace: services.RECOVERY_WORKSPACE,
    case: key,
    number: k.number,
    at: nowISO(),
    included: autoRecoveryIncluded(cid),
    bundle: {
      integrityRecords: b.integrityRecords.filter((f) => f.case.number === k.number),
      cases: [clone(k)],
      docs: clone(b.docs.filter((d) => d.caseId === cid)),
      reinsp: clone(b.reinsp.filter((r) => r.caseId === cid)),
      events: { [cid]: clone(eventsFor(cid)) },
      recordAttempts: Object.fromEntries(Object.entries(editor.RECORD_ATTEMPTS).filter(([, v]) => v.cid === cid)),
      checkpoints: { [cid]: clone(checkpointFor(cid) || null) },
      seq: b.seq,
      work: {
        entry: {},
        acc: null,
        walk: editor.WORK.walk?.context?.startsWith(cid + "|") ? clone(editor.WORK.walk) : null,
        recordForms: Object.fromEntries(Object.entries(editor.WORK.recordForms || {}).filter(([id]) => doc(id.split(":")[0])?.caseId === cid)),
      },
    },
    pending: clone(workspace.PENDING.filter((p) => p.cid === cid)),
  };
}

// The backup of import work in progress, which has no case of its own yet.
/** @param {AutomaticRecoveryServices} services @param {string} key @returns {RecoveryBackup} */
function importRecoveryBackup(services, key) {
  return {
    format: "madison-draft-recovery",
    version: 1,
    build: BUILD,
    workspace: services.RECOVERY_WORKSPACE,
    case: key,
    number: "Import in progress",
    at: nowISO(),
    included: ["saved import work"],
    bundle: {
      cases: [],
      docs: [],
      reinsp: [],
      events: {},
      recordAttempts: {},
      checkpoints: {},
      seq: workspace.seq,
      work: clone(editor.WORK),
    },
    pending: [],
  };
}

// Write each changed backup through the helper; unchanged ones are skipped and failures are listed together.
/** @param {AutomaticRecoveryServices} services @param {RecoveryJob[]} jobs */
async function autoBackupUnfinished(services, jobs) {
  if (!jobs.length) return;
  /** @type {string[]} */
  const errors = [];
  for (const job of jobs) {
    const signature = stableJSON({ bundle: job.backup.bundle, pending: job.backup.pending, included: job.backup.included });
    const key = job.workspace + "|" + job.case;
    if (recovery.RECOVERY_SIGNATURES[key] === signature) continue;
    try {
      await services.helperJSON("/draft-backups/write", job);
      recovery.RECOVERY_SIGNATURES[key] = signature;
      recovery.RECOVERY.at = nowISO();
    } catch (error) {
      errors.push((job.backup.number || job.case) + ": " + failureText(error));
    }
  }
  recovery.RECOVERY.error = errors.join("; ");
}

/** @param {AutomaticRecoveryServices} services */
export function createAutomaticRecovery(services) {
  const recoveryWorkspace = () => autoRecoveryWorkspace(services);
  /** @param {string} cid */
  const recoveryCaseKey = (cid) => autoRecoveryCaseKey(services, cid);
  const recoveryIncluded = autoRecoveryIncluded;
  /** @param {string} cid @param {string} key */
  const recoverySnapshot = (cid, key) => autoRecoverySnapshot(services, cid, key);
  /** @returns {RecoveryJob[]} */
  function recoveryJobs() {
    const workspaceId = services.RECOVERY_WORKSPACE;
    if (!workspaceId) throw new Error("Browser workspace identity cannot be stored");
    /** @type {{cid: string | null, key: string | null}[]} */
    const jobs = workspace.CASES.filter((k) => recoveryIncluded(k.id).length).map((k) => ({ cid: k.id, key: recoveryCaseKey(k.id) }));
    if (editor.state.acc || editor.WORK.acc || String(editor.WORK.entry?.["lookup-number"] || "").trim())
      jobs.push({ cid: null, key: "00000000000000000000000000000000" });
    return jobs.map((job) => {
      if (!job.key) throw new Error("Case backup identity cannot be stored");
      const backup = job.cid ? recoverySnapshot(job.cid, job.key) : importRecoveryBackup(services, job.key);
      return { workspace: workspaceId, case: job.key, backup };
    });
  }

  /** @param {RecoveryJob[]} jobs */
  const backupUnfinished = (jobs) => autoBackupUnfinished(services, jobs);
  function scheduleRecoveryBackup() {
    if (!startup.HELPER) return;
    services.clearTimeout(recovery.RECOVERY_TIMER);
    recovery.RECOVERY_TIMER = services.setTimeout(() => {
      let jobs;
      try {
        jobs = recoveryJobs();
      } catch (e) {
        recovery.RECOVERY.error = failureText(e);
        services.renderRecoveryStatus();
        return;
      }
      recovery.RECOVERY_NEXT = jobs; // Keep only the latest successfully saved browser state.
      if (recovery.RECOVERY_BUSY) return;
      recovery.RECOVERY_BUSY = true;
      (async () => {
        while (recovery.RECOVERY_NEXT) {
          const pending = recovery.RECOVERY_NEXT;
          recovery.RECOVERY_NEXT = null;
          try {
            await backupUnfinished(pending);
          } catch (e) {
            recovery.RECOVERY.error = failureText(e) || String(e);
          }
          services.renderRecoveryStatus();
        }
        recovery.RECOVERY_BUSY = false;
      })().catch((e) => {
        recovery.RECOVERY_BUSY = false;
        recovery.RECOVERY.error = failureText(e);
        services.renderRecoveryStatus();
      });
    }, 700);
  }
  return {
    recoveryWorkspace,
    recoveryCaseKey,
    recoverySnapshot,
    recoveryJobs,
    backupUnfinished,
    scheduleRecoveryBackup,
    ...(__TEST_BUILD__ ? { recoveryIncluded } : {}),
  };
}
