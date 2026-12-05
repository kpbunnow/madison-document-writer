// A changed shared case: the review dialog, keeping local work, replacing it, and applying chosen fields.
import { workspaceState as workspace } from "./workspace_state.js";
import { kase } from "./writer_queries.js";
import { html, raw } from "./screen_html.js";
import { editorState as editor } from "./editor_state.js";
import { caseFileFault } from "./case_file_rules.js";
import { stableJSON, clone, assignOwnData, caseDetails } from "./record_values.js";
import { languageCatalogReadSharedCase, stageSharedReplacement, languageCatalogLocalCaseWork } from "./language_catalog_compare.js";
import { recoveryProofGuard } from "./record_integrity.js";
import { nowISO } from "./calendar.js";
import { esc } from "./presentation_format.js";

export function languageCatalogSharedChangeModal(services) {
  const c = workspace.PREFLIGHT_CONFLICT;
  if (!c) return "";
  const k = kase(c.cid),
    v = c.comparison;
  return html`<div class="modal"><div class="modal-box" role="dialog" aria-modal="true" aria-label="Shared case reconciliation"><div class="modal-h"><h2>Review shared case</h2></div>\n  <div class="modal-b"><p>Case ${k.number}: ${v.detail}. Your drafts and pending identities are retained.</p>\n  ${raw(
    "".concat(
      v.fields?.length
        ? html`<table><thead><tr><th>Field</th><th>Local</th><th>Shared</th><th>Resolution</th></tr></thead><tbody>${raw(languageCatalogConflictControls(services, c))}</tbody></table>`
        : "",
    ),
  )}\n  <p>Keeping local work resumes ${c.action}. Issuance still requires reconciliation with the current shared record.</p></div>\n  <div class="modal-f">${raw("".concat(v.kind === "conflict" ? '<button class="btn btn-primary" data-conflict-apply>Apply field choices and save</button>' : ""))}<button class="btn" data-shared-export>Export local work</button><button class="btn" data-shared-current ${raw(c.file ? "" : "disabled")}>Open current shared case</button><button class="btn" data-shared-local>Keep working locally</button></div></div></div>`;
}

export function languageCatalogKeepChangedLocal(services) {
  const c = workspace.PREFLIGHT_CONFLICT;
  if (!c) return;
  workspace.PREFLIGHT_CONFLICT = null;
  editor.state.modal = null;
  workspace.PREFLIGHT_NOTICE = "Local work retained. Resolve shared differences before publication.";
  c.continuation();
}

/* Replacing local work needs a recovery identity, no unconfirmed saves, and a valid shared file for the same case. */
export function requireReplaceableCase(services, c, k, key) {
  if (!services.RECOVERY_WORKSPACE || !key) throw new Error("Recovery identity unavailable");
  if (
    workspace.PENDING.some((p) => p.cid === k.id) ||
    workspace.DOCS.some((d) => d.caseId === k.id && d.pendingAmendment) ||
    Object.values(editor.RECORD_ATTEMPTS).some((x) => x.cid === k.id)
  )
    throw new Error("Confirm pending save identities before replacing this case.");
  if (caseFileFault(c.file) || c.file.case.id !== k.id) throw new Error("Shared case is invalid or has a different identity.");
}

export const sameSharedFile = (fresh, file) =>
  stableJSON(fresh.case) === stableJSON(file.case) && stableJSON(fresh.events) === stableJSON(file.events);

export async function languageCatalogOpenChangedShared(services) {
  const c = workspace.PREFLIGHT_CONFLICT,
    k = c && kase(c.cid);
  if (!k?.id || !c.file) return;
  try {
    const key = services.recoveryCaseKey(k.id);
    requireReplaceableCase(services, c, k, key);
    const backup = services.recoverySnapshot(k.id, key);
    backup.preReplacement = true;
    await services.helperJSON("/draft-backups/write", { workspace: services.RECOVERY_WORKSPACE, case: key, backup });
    if (!confirm("Recovery copy saved. Replace local work for " + k.number + " with the current shared record?")) return;
    const fresh = await languageCatalogReadSharedCase(services, k);
    if (!sameSharedFile(fresh, c.file)) throw new Error("Shared case changed again. Review it before replacing local work.");
    if (workspace.PREFLIGHT_CONFLICT !== c) return;
    await installChangedShared(services, k, fresh);
  } catch (e) {
    services.toast("Local work kept: " + e.message);
  }
}

export function workspacePatchContext() {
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

export async function retainCurrentWorkspacePatch(services) {
  for (;;) {
    const before = workspacePatchContext(),
      proofGuard = recoveryProofGuard(services.recordIntegrity),
      current = clone(services.draftBundle());
    if (!(await services.idbSet("drafts", current)))
      throw new Error("The latest work could not be saved. Keep this tab open and download a workspace backup.");
    if (before === workspacePatchContext() && proofGuard.unchanged())
      throw new Error("Workspace change cancelled because newer work arrived. The newer work has been saved; review the change again.");
  }
}

export async function writeWorkspacePatch(
  services,
  staged,
  before,
  commit,
  failure = "Browser storage could not save the change. Local work was kept.",
) {
  const proofGuard = recoveryProofGuard(services.recordIntegrity);
  if (!(await services.idbSet("drafts", staged))) throw new Error(failure);
  if (before !== workspacePatchContext() || !proofGuard.unchanged()) await retainCurrentWorkspacePatch(services);
  return commit(staged);
}

export async function installChangedShared(services, k, fresh) {
  if (editor.WORK_PATCH) throw new Error("Another workspace change is saving");
  const previous = editor.WORK_PATCH,
    requested = workspacePatchContext();
  let unlock;
  editor.WORK_PATCH = new Promise((resolve) => {
    unlock = resolve;
  });
  try {
    await editor.LOCAL_SAVE_CHAIN;
    if (requested !== workspacePatchContext()) throw new Error("Workspace change cancelled because newer work arrived. Current work was kept.");
    const staged = stageSharedReplacement(services, k, fresh);
    return await writeWorkspacePatch(
      services,
      staged,
      requested,
      () => {
        workspace.CASES = staged.cases;
        workspace.DOCS = staged.docs;
        workspace.REINSP = staged.reinsp;
        workspace.EVENTS = staged.events;
        editor.RECORD_ATTEMPTS = staged.recordAttempts;
        workspace.SAVE_CHECKPOINTS = staged.checkpoints;
        editor.WORK = staged.work;
        services.clearWalk();
        services.project();
        workspace.PREFLIGHT_CONFLICT = null;
        editor.state.modal = null;
        editor.state.screen = "cases";
        services.render();
      },
      "Browser storage could not save the replacement.",
    );
  } finally {
    editor.WORK_PATCH = previous;
    unlock();
  }
}

export async function languageCatalogPersistWorkspacePatch(services, prepare, commit) {
  const requested = workspacePatchContext();
  if (editor.WORK_PATCH) throw new Error("Another workspace change is saving");
  let unlock;
  editor.WORK_PATCH = new Promise((resolve) => {
    unlock = resolve;
  });
  try {
    await editor.LOCAL_SAVE_CHAIN;
    if (requested !== workspacePatchContext()) throw new Error("Workspace change cancelled because newer work arrived. Current work was kept.");
    services.captureWork();
    const before = workspacePatchContext(),
      staged = prepare(clone(services.draftBundle()));
    return await writeWorkspacePatch(services, staged, before, () => {
      commit(staged);
      editor.LOCAL_SAVE = { ok: true, at: nowISO(), saving: false };
      ++editor.LOCAL_CHANGED;
      workspace.DIRTY = false;
      services.scheduleRecoveryBackup();
      return true;
    });
  } finally {
    unlock();
    editor.WORK_PATCH = null;
  }
}

export function languageCatalogResolvedCaseFields(services, local, shared, comparison, choices) {
  if (comparison.kind !== "conflict" || !comparison.merged) throw new Error("Only case field conflicts can be merged here");
  const merged = clone(comparison.merged);
  for (const f of comparison.fields) {
    if (!f.localChanged || !f.sharedChanged) continue;
    const choice = choices[f.field];
    if (!choice || !["mine", "shared", "merge"].includes(choice.kind)) throw new Error("Choose how to resolve " + f.field);
    const value = choice.kind === "mine" ? f.local : choice.kind === "shared" ? f.shared : choice.value;
    if (f.field === "id" || f.field === "number") throw new Error("Case identity cannot be merged");
    if (typeof value !== typeof f.local && typeof value !== typeof f.shared) throw new Error("The merged " + f.field + " has the wrong value type");
    if (value === undefined) delete merged[f.field];
    else assignOwnData(merged, { [f.field]: clone(value) });
  }
  merged.id = local.id;
  merged.number = local.number;
  return merged;
}

export function languageCatalogFriendlyField(services, value) {
  if (value === undefined) return "(absent)";
  if (Array.isArray(value)) return value.map((...args) => languageCatalogFriendlyField(services, ...args)).join("\n");
  if (value && typeof value === "object")
    return Object.entries(value)
      .map(([k, v]) => k + ": " + languageCatalogFriendlyField(services, v))
      .join("\n");
  return String(value);
}

export function languageCatalogConflictControls(services, c) {
  return c.comparison.fields
    .map(
      (f, n) =>
        '<tr><th scope="row">' +
        `${esc(f.field)}` +
        "</th><td>" +
        `${esc(languageCatalogFriendlyField(services, f.local))}` +
        "</td><td>" +
        `${esc(languageCatalogFriendlyField(services, f.shared))}` +
        "</td><td>" +
        "".concat(
          f.localChanged && f.sharedChanged && !["id", "number"].includes(f.field)
            ? html`<label>Resolution for ${f.field} <select data-conflict-choice="${raw(n)}"><option value="">Choose…</option><option value="mine">Keep mine</option><option value="shared">Take shared</option><option value="merge">Merge field</option></select></label><label>Merged ${f.field} <textarea data-conflict-value="${raw(n)}">${typeof f.local === "string" ? f.local : JSON.stringify(f.local, null, 2)}</textarea></label>${raw("".concat(typeof f.local === "string" ? "" : "<small>Structured fields use JSON to preserve their value type.</small>"))}`
            : `${f.localChanged ? "Keep local independent change" : "Take shared independent change"}`,
        ) +
        "</td></tr>",
    )
    .join("");
}

export async function languageCatalogApplyConflict(services) {
  const c = workspace.PREFLIGHT_CONFLICT;
  if (!c || editor.RESOLUTION_BUSY) return;
  try {
    if (
      workspace.PENDING.some((p) => p.cid === c.cid && p.idempotencyEvent) ||
      workspace.DOCS.some((d) => d.caseId === c.cid && d.pendingAmendment) ||
      Object.values(editor.RECORD_ATTEMPTS).some((x) => x.cid === c.cid)
    )
      throw new Error("Confirm the pending official save before merging case details");
    if (c.comparison.added && languageCatalogLocalCaseWork(services, c.cid))
      throw new Error("Shared history changed while local work is unfinished. Export local work and review the shared case before merging fields.");
    const choices = Object.create(null);
    c.comparison.fields.forEach((f, n) => {
      const el = document.querySelector('[data-conflict-choice="' + n + '"]');
      if (!el) return;
      let value = document.querySelector('[data-conflict-value="' + n + '"]')?.value;
      if (el.value === "merge" && typeof f.local !== "string") value = JSON.parse(value);
      choices[f.field] = { kind: el.value, value };
    });
    const merged = languageCatalogResolvedCaseFields(services, kase(c.cid), c.file.case, c.comparison, choices);
    editor.RESOLUTION_BUSY = true;
    document.querySelectorAll("#overlay button,#overlay input,#overlay select,#overlay textarea").forEach((el) => (el.disabled = true));
    const fresh = await languageCatalogReadSharedCase(services, kase(c.cid));
    if (!sameSharedFile(fresh, c.file)) throw new Error("Shared case changed again; review it again before merging");
    const key = services.recoveryCaseKey(c.cid);
    if (!services.RECOVERY_WORKSPACE || !key) throw new Error("Recovery identity unavailable");
    const backup = services.recoverySnapshot(c.cid, key);
    backup.preReplacement = true;
    await services.helperJSON("/draft-backups/write", { workspace: services.RECOVERY_WORKSPACE, case: key, backup });
    await languageCatalogPersistWorkspacePatch(
      services,
      (staged) => {
        staged.cases = staged.cases.map((k) => (k.id === c.cid ? merged : k));
        staged.checkpoints[c.cid] = { case: caseDetails(fresh.case), events: fresh.events.map((e) => e.id) };
        return staged;
      },
      (staged) => {
        workspace.CASES = staged.cases;
        workspace.SAVE_CHECKPOINTS = staged.checkpoints;
      },
    );
    workspace.PREFLIGHT_CONFLICT = null;
    editor.state.modal = null;
    workspace.PREFLIGHT_NOTICE = "Case field choices saved on this device. Writing the shared record checks it again.";
    editor.RESOLUTION_BUSY = false;
    await services.saveCaseFile(c.cid);
    services.render();
  } catch (error) {
    editor.RESOLUTION_BUSY = false;
    services.toast(error.message, { severity: "error" });
    services.render();
  }
}
