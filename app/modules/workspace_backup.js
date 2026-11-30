import { workspaceState as workspace } from "./workspace_state.js";
import { editorState as editor } from "./editor_state.js";
import { recordDay } from "../assets/shared.js";
import { badIds, caseFileFault, ID_OK } from "./case_file_rules.js";
import { project } from "./case_records.js";
import { clone, stableJSON } from "./record_values.js";
import { SCHEMA } from "./document_types.js";
import { nowISO } from "./calendar.js";
import { BUILD } from "./data/build_identity.js";
import { canonicalJSON, verifyIntegrity, recoveryProofGuard } from "./record_integrity.js";

function requireEmptyWorkspaceForBackup(services) {
  if (workspace.CASES.length || services.hasSetupWork() || Object.values(editor.WORK.recordForms || {}).some((x) => x.text || x.external))
    throw new Error("Restore in an empty workspace or browser profile. Existing work has been kept; download its backup first.");
}

/* Retained integrity proofs are verified by the integrity owner, which reads each as a case-file object. */
function integrityRecordFault(records) {
  if (records === undefined) return "";
  if (!Array.isArray(records) || records.some((x) => !x || typeof x !== "object" || Array.isArray(x)))
    return "The backup has invalid integrity records.";
  try {
    canonicalJSON(records);
  } catch {
    return "The backup has invalid integrity records.";
  }
  return "";
}

async function requireRestorableIntegrity(records) {
  // Do not install proofs until persistence succeeds. Invalid verdicts remain restorable as read-only evidence.
  for (const record of records || []) await verifyIntegrity(record);
}

function validateBackupCases(b) {
  const numbers = new Set(),
    ids = new Set();
  b.cases.forEach((k) => {
    if (numbers.has(k.number) || ids.has(k.id)) throw new Error("Duplicate cases in the backup.");
    numbers.add(k.number);
    ids.add(k.id);
    if (workspace.CASES.some((c) => c.id === k.id || c.number === k.number))
      throw new Error(
        "Case " +
          k.number +
          " is already on this workspace. Its current work has been kept. Restore this backup in an empty browser profile, or remove that case from this workspace only after saving its work.",
      );
    const fault = caseFileFault({ format: "madison-case-file", schema: SCHEMA, case: k, inspectors: [], events: b.events[k.id] || [] });
    if (fault) throw new Error(fault);
  });
  return ids;
}

function validateBackupWorkingPapers(b, value, ids) {
  b.docs.forEach((d) => {
    if (!d.draft || !ids.has(d.caseId) || !ID_OK.test(d.id) || !Array.isArray(d.items) || d.items.some((i) => !i.id || !Array.isArray(i.sections)))
      throw new Error("Invalid document draft.");
  });
  b.reinsp.forEach((r) => {
    if (!r.draft || !ids.has(r.caseId) || !ID_OK.test(r.id) || !r.results || typeof r.results !== "object")
      throw new Error("Invalid inspection worksheet.");
  });
  if (Object.keys(b.events).some((cid) => !ids.has(cid)) || (value.pending && !Array.isArray(value.pending)))
    throw new Error("The backup contains unrelated case records.");
  const draftIds = b.docs.map((d) => d.id),
    visitIds = b.reinsp.map((r) => r.id);
  if (new Set(draftIds).size !== draftIds.length || new Set(visitIds).size !== visitIds.length)
    throw new Error("Duplicate working paper identities.");
}

function validateBackupPending(b, value, ids) {
  for (const p of value.pending || []) {
    let file;
    try {
      file = JSON.parse(p.body);
    } catch {
      throw new Error("Invalid pending case file.");
    }
    if (!ids.has(p.cid) || file.case?.id !== p.cid || caseFileFault(file)) throw new Error("Invalid pending case record.");
  }
  for (const holder of Object.values(b.recordAttempts || {})) {
    if (
      !ids.has(holder.cid) ||
      !holder.pendingAmendment ||
      !["document.voided", "document.annotated", "document.reconciled", "document.served"].includes(holder.pendingAmendment.type)
    )
      throw new Error("Invalid pending record action.");
  }
}

function validateWorkspaceBackupRecords(b, value) {
  const integrityFault = integrityRecordFault(b.integrityRecords);
  if (integrityFault) throw new Error(integrityFault);
  const ids = validateBackupCases(b);
  validateBackupWorkingPapers(b, value, ids);
  validateBackupPending(b, value, ids);
  return ids;
}

function backupRestoreContext() {
  return stableJSON([
    workspace.CASES,
    workspace.DOCS,
    workspace.REINSP,
    workspace.EVENTS,
    workspace.PENDING,
    workspace.SAVE_CHECKPOINTS,
    workspace.seq,
    editor.WORK,
    editor.RECORD_ATTEMPTS,
    editor.state,
  ]);
}

async function retainChangedWorkspace(services) {
  for (;;) {
    const before = backupRestoreContext(),
      proofGuard = recoveryProofGuard(services.recordIntegrity),
      current = clone(services.draftBundle()),
      pending = clone(workspace.PENDING);
    if (!(await services.idbSet("drafts", current)) || !(await services.idbSet("pending", pending)))
      throw new Error("The latest work could not be saved. Keep this tab open and download a workspace backup.");
    if (before === backupRestoreContext() && proofGuard.unchanged())
      throw new Error("Restore cancelled because the workspace changed. The newer work has been saved; select the backup again when ready.");
  }
}

function restoredWorkspaceBundle(services, b) {
  return {
    ...services.draftBundle(),
    cases: workspace.CASES.concat(b.cases),
    docs: workspace.DOCS.filter((d) => d.draft).concat(b.docs),
    reinsp: workspace.REINSP.filter((r) => r.draft).concat(b.reinsp),
    events: { ...workspace.EVENTS, ...b.events },
    recordAttempts: { ...editor.RECORD_ATTEMPTS, ...(b.recordAttempts || {}) },
    checkpoints: { ...workspace.SAVE_CHECKPOINTS, ...(b.checkpoints || {}) },
    integrityRecords: b.integrityRecords || [],
    seq: Math.max(workspace.seq, b.seq || 0),
    work: clone(b.work || editor.WORK),
  };
}

function installWorkspaceBackup(merged, value, ids) {
  workspace.CASES = merged.cases;
  workspace.EVENTS = merged.events;
  workspace.DOCS = merged.docs;
  workspace.REINSP = merged.reinsp;
  editor.RECORD_ATTEMPTS = merged.recordAttempts;
  workspace.SAVE_CHECKPOINTS = merged.checkpoints;
  editor.WORK = merged.work;
  editor.WORK.entry = editor.WORK.entry || {};
  editor.WORK.recordForms = editor.WORK.recordForms || {};
  editor.state.acc = editor.WORK.acc || null;
  workspace.seq = merged.seq;
  // Recoverable case snapshots remain in bundle.events even if queue storage fails.
  workspace.PENDING = workspace.PENDING.concat((value.pending || []).filter((p) => ids.has(p.cid)));
}

async function restoreWorkspaceBackupOnce(services, value) {
  if (!value || value.format !== "madison-workspace-backup" || ![1, 2].includes(value.version) || !value.bundle)
    throw new Error("Choose a Madison workspace backup.");
  const b = value.bundle;
  requireEmptyWorkspaceForBackup(services);
  if (!Array.isArray(b.cases) || !Array.isArray(b.docs) || !Array.isArray(b.reinsp) || !b.events || badIds(b))
    throw new Error("The backup has invalid working records.");
  const ids = validateWorkspaceBackupRecords(b, value);
  const before = backupRestoreContext();
  await requireRestorableIntegrity(b.integrityRecords);
  requireEmptyWorkspaceForBackup(services);
  if (before !== backupRestoreContext()) throw new Error("Restore cancelled because the workspace changed. Current work has been kept.");
  const merged = restoredWorkspaceBundle(services, b),
    proofGuard = recoveryProofGuard(services.recordIntegrity, merged.integrityRecords);
  if (!(await services.idbSet("drafts", merged))) throw new Error("This device cannot save the restored workspace. Nothing has been changed.");
  const stillCurrent = () => before === backupRestoreContext() && proofGuard.unchanged();
  if (!stillCurrent()) await retainChangedWorkspace(services);
  const restored = await services.recordIntegrity.restore(merged.integrityRecords, stillCurrent);
  if (restored === false || before !== backupRestoreContext() || !proofGuard.installed()) await retainChangedWorkspace(services);
  installWorkspaceBackup(merged, value, ids);
  const view = stableJSON(editor.state);
  await services.idbSet("pending", workspace.PENDING);
  project();
  if (view !== stableJSON(editor.state)) return true;
  editor.state.screen = "cases";
  editor.state.modal = null;
  services.render();
  return true;
}

// Whole-workspace backup coordination; the file picker and integrity/storage authority stay supplied.
export function createWorkspaceBackup(services) {
  function downloadWorkspace() {
    services.captureWork();
    const bundle = clone(services.draftBundle());
    services.downloadFile(
      "Madison-workspace-" + recordDay(services.today) + ".json",
      JSON.stringify(
        { format: "madison-workspace-backup", version: 2, build: BUILD, exported: nowISO(), bundle, pending: clone(workspace.PENDING) },
        null,
        2,
      ),
    );
    services.toast("Workspace backup downloaded, including unfinished work. Keep it in an approved location.");
  }

  async function restoreWorkspaceBackup(value) {
    if (editor.WORK_PATCH) throw new Error("Another workspace change is saving");
    const previousPatch = editor.WORK_PATCH;
    let unlock;
    editor.WORK_PATCH = new Promise((resolve) => {
      unlock = resolve;
    });
    let restored;
    try {
      const requested = backupRestoreContext();
      await editor.LOCAL_SAVE_CHAIN;
      if (requested !== backupRestoreContext()) throw new Error("Restore cancelled because the workspace changed. Current work has been kept.");
      restored = await restoreWorkspaceBackupOnce(services, value);
    } finally {
      editor.WORK_PATCH = previousPatch;
      unlock();
    }
    if (restored) {
      await services.saveDrafts();
      await services.refreshArtifactLocations();
      services.toast("Workspace restored. Unfinished work is ready to continue; nothing was issued by restoring it.");
    }
    return restored;
  }
  return { downloadWorkspace, restoreWorkspaceBackup };
}
