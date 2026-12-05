// Recovery-copy checks: envelope and bundle shape, integrity, related work, references and local-history compatibility.
import { caseFileFault, badIds } from "./case_file_rules.js";
import { canonicalJSON } from "./record_integrity.js";
import { clone, stableJSON } from "./record_values.js";
import { recoveryState as recovery } from "./recovery_state.js";
import { editorState as editor } from "./editor_state.js";
import { eventsFor, doc } from "./writer_queries.js";
import { workspaceState as workspace } from "./workspace_state.js";

/* The fields an import-only recovery owns: the case-number lookup entry and the retained import review. Everything else
   in the working context belongs to cases already in the workspace. */
export const IMPORT_FIELDS = ["acc", "entry"];

export function requireRecoveryIntegrity(records, k) {
  if (records === undefined) return;
  try {
    if (!Array.isArray(records) || records.some((f) => !k || caseFileFault(f) || f.case.number !== k.number))
      throw new Error("Unrelated or malformed retained evidence");
    canonicalJSON(records);
  } catch {
    throw new Error("The backup has invalid or unrelated integrity records.");
  }
}

export function importOnlyWork(current, saved) {
  const work = clone(current || {});
  IMPORT_FIELDS.forEach((field) => {
    if (saved && saved[field] !== undefined) work[field] = clone(saved[field]);
    else delete work[field];
  });
  return work;
}

export function recoverySharedConflict(value) {
  return ["invalid", "history-conflict", "conflict", "shared-history"].includes(value?.kind);
}

export const recoveryEnvelopeValid = (b, row) =>
  !!b && b.format === "madison-draft-recovery" && b.version === 1 && b.workspace === row.workspace && b.case === row.case;

export const recoveryBundleValid = (bundle) =>
  !!bundle &&
  Array.isArray(bundle.cases) &&
  Array.isArray(bundle.docs) &&
  Array.isArray(bundle.reinsp) &&
  !!bundle.events &&
  !!bundle.work &&
  typeof bundle.work.recordForms === "object" &&
  !!bundle.work.recordForms;

export function requireRecoveryShape(b, row) {
  if (!recoveryEnvelopeValid(b, row) || !recoveryBundleValid(b.bundle) || !Array.isArray(b.pending) || b.bundle.cases.length > 1 || badIds(b.bundle))
    throw new Error("Invalid or unsupported recovery backup");
  requireRecoveryIntegrity(b.bundle.integrityRecords, b.bundle.cases[0]);
}

export function requireRelatedRecoveryWork(b, k, cid) {
  if (
    b.bundle.docs.some((d) => !d.draft || d.caseId !== cid || !Array.isArray(d.items)) ||
    b.bundle.reinsp.some((r) => !r.draft || r.caseId !== cid || !r.results) ||
    Object.keys(b.bundle.events).some((id) => id !== cid) ||
    Object.values(b.bundle.recordAttempts || {}).some((x) => x.cid !== cid) ||
    b.pending.some(
      (p) =>
        p.cid !== cid ||
        (() => {
          try {
            const file = JSON.parse(p.body);
            return caseFileFault(file) || file.case.id !== cid || file.case.number !== k.number;
          } catch {
            return true;
          }
        })(),
    )
  )
    throw new Error("Backup contains unrelated or invalid work");
}

export function requireRecoveryReferences(services, b, k, cid) {
  const docs = new Map(b.bundle.docs.map((d) => [d.id, d]));
  if (
    k &&
    (b.bundle.reinsp.some((r) => {
      const source = (b.bundle.events[cid] || []).find((e) => e.payload?.snapshot?.id === r.sourceDocId)?.payload.snapshot;
      return !source || source.caseId !== cid || Object.keys(r.results).some((id) => !source.items.some((it) => it.id === id));
    }) ||
      Object.keys(b.bundle.work.recordForms).some((id) => {
        const docId = id.split(":")[0];
        return !docs.has(docId) && !(b.bundle.events[cid] || []).some((e) => e.payload?.snapshot?.id === docId);
      }) ||
      (b.bundle.work.walk &&
        (!b.bundle.reinsp.some((r) => r.draft && services.walkIdentity(r) === b.bundle.work.walk.context) ||
          !b.bundle.reinsp.some(
            (r) =>
              r.id === b.bundle.work.walk.context.split("|")[1] &&
              (b.bundle.events[cid] || []).some(
                (e) => e.payload?.snapshot?.id === r.sourceDocId && e.payload.snapshot.items.some((it) => it.id === b.bundle.work.walk.item),
              ),
          ))))
  )
    throw new Error("Backup has inconsistent document or walk-through references");
}

export function recoverySelectionChanged(selection, b) {
  return selection !== recovery.RECOVERY_SELECT_SEQ || recovery.RECOVERY.selected !== b || editor.state.modal !== "recovery";
}

export function requireCompatibleLocalHistory(b, k, current) {
  if (current && (current.id !== k.id || current.number !== k.number)) throw new Error("The case number or identity conflicts with local work.");
  if (current) {
    const backed = new Map((b.bundle.events[k.id] || []).map((e) => [e.id, e]));
    if (eventsFor(k.id).some((e) => !backed.has(e.id) || stableJSON(e) !== stableJSON(backed.get(e.id))) || current.id !== k.id)
      throw new Error("The local case has different issued history. Export both copies and reconcile before restoring.");
  }
}

export function recoveryWorkMatches(b, k) {
  return (
    stableJSON(workspace.DOCS.filter((d) => d.draft && d.caseId === k.id)) === stableJSON(b.bundle.docs) &&
    stableJSON(workspace.REINSP.filter((r) => r.draft && r.caseId === k.id)) === stableJSON(b.bundle.reinsp) &&
    stableJSON(workspace.PENDING.filter((p) => p.cid === k.id)) === stableJSON(b.pending) &&
    stableJSON(Object.fromEntries(Object.entries(editor.WORK.recordForms || {}).filter(([id]) => doc(id.split(":")[0])?.caseId === k.id))) ===
      stableJSON(b.bundle.work.recordForms) &&
    stableJSON(editor.WORK.walk?.context?.startsWith(k.id + "|") ? editor.WORK.walk : null) === stableJSON(b.bundle.work.walk || null)
  );
}
