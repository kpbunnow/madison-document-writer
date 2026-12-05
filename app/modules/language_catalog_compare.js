// Shared-case comparison: reading the shared copy, comparing its events and fields with local work, and the preflight notice.
import { ownValue, stableJSON, assignOwnData, clone, caseDetails } from "./record_values.js";
import { caseNumberKey } from "../assets/shared.js";
import { editorState as editor } from "./editor_state.js";
import { checkpointFor, doc } from "./writer_queries.js";
import { workspaceState as workspace } from "./workspace_state.js";
import { caseFileName, caseFileFault } from "./case_file_rules.js";

export function mergeComparedCaseFields(fields, merged, a, b) {
  for (const field of new Set([...Object.keys(a), ...Object.keys(merged)])) {
    const local = ownValue(a, field),
      shared = ownValue(merged, field),
      baseline = ownValue(b, field);
    if (field === "id" || (field === "number" && caseNumberKey(local) === caseNumberKey(shared)) || stableJSON(local) === stableJSON(shared))
      continue;
    const lc = b ? stableJSON(local) !== stableJSON(baseline) : true;
    const rc = b ? stableJSON(shared) !== stableJSON(baseline) : true;
    fields.push({ field, local, shared, localChanged: lc, sharedChanged: rc });
    if (lc && !rc) {
      if (local === undefined) delete merged[field];
      else assignOwnData(merged, { [field]: clone(local) });
    }
  }
}

export function sharedComparisonKind(conflict, added, unfinished, remoteDetails, localDetails, localEvents) {
  return conflict
    ? "conflict"
    : added.length && unfinished
      ? "history-conflict"
      : added.length
        ? "shared-history"
        : remoteDetails && localDetails
          ? "compatible"
          : remoteDetails
            ? "shared-only"
            : localDetails || localEvents.length
              ? "local-only"
              : "unchanged";
}

export function preflightViewChanged(wasScreen, wasDoc, wasVisit) {
  return editor.state.screen !== wasScreen || editor.state.docId !== wasDoc || editor.state.reinspId !== wasVisit;
}

export function sharedComparisonNeedsReview(services, cid, k, comparison, localCaseWork) {
  return (
    ["invalid", "conflict", "history-conflict"].includes(comparison.kind) ||
    (comparison.kind === "shared-history" && (localCaseWork(cid) || services.caseUnsaved(k))) ||
    (comparison.kind === "shared-only" && !checkpointFor(cid) && localCaseWork(cid))
  );
}

export function sharedPreflightNotice(comparison) {
  return comparison.kind === "unavailable"
    ? "Shared case unavailable; final publication will recheck it."
    : comparison.kind === "missing"
      ? "No shared case file yet; publication will verify this."
      : comparison.kind === "local-only"
        ? "Local changes retained; publication will reconcile them."
        : "Shared history checked.";
}

export function stageSharedReplacement(services, k, fresh) {
  return {
    ...services.draftBundle(),
    cases: workspace.CASES.filter((x) => x.id !== k.id).concat([clone(fresh.case)]),
    docs: workspace.DOCS.filter((d) => d.caseId !== k.id),
    reinsp: workspace.REINSP.filter((r) => r.caseId !== k.id),
    events: { ...workspace.EVENTS, [k.id]: clone(fresh.events) },
    recordAttempts: Object.fromEntries(Object.entries(editor.RECORD_ATTEMPTS).filter(([, x]) => x.cid !== k.id)),
    checkpoints: { ...workspace.SAVE_CHECKPOINTS, [k.id]: { case: caseDetails(fresh.case), events: fresh.events.map((e) => e.id) } },
    work: {
      ...clone(editor.WORK),
      walk: editor.WORK.walk?.context?.startsWith(k.id + "|") ? null : editor.WORK.walk,
      recordForms: Object.fromEntries(Object.entries(editor.WORK.recordForms || {}).filter(([id]) => doc(id.split(":")[0])?.caseId !== k.id)),
    },
  };
}

export async function languageCatalogReadSharedCase(services, k) {
  if (workspace.CASEDIR?.helper) return (await services.helperJSON("/cases/resolve?number=" + encodeURIComponent(k.number))).file;
  if (workspace.CASEDIR && !workspace.NEEDGRANT) {
    const fh = await workspace.CASEDIR.getFileHandle(caseFileName(k));
    return JSON.parse(await (await fh.getFile()).text());
  }
  throw new Error("Shared case storage is unavailable");
}

export function languageCatalogLocalCaseWork(services, cid) {
  return (
    workspace.DOCS.some((d) => d.draft && d.caseId === cid) ||
    workspace.REINSP.some((r) => r.draft && r.caseId === cid) ||
    workspace.PENDING.some((p) => p.cid === cid) ||
    Object.values(editor.RECORD_ATTEMPTS).some((x) => x.cid === cid) ||
    workspace.DOCS.some((d) => d.caseId === cid && d.pendingAmendment)
  );
}

/* Why a shared case cannot be compared with the local one, or "" when it is an intact copy of the same case. */
export function sharedIdentityFault(services, local, shared) {
  const fault =
    services.recordIntegrity.status(shared.case).valid === false ? "This record was changed outside the program. Read-only." : caseFileFault(shared);
  if (fault || caseNumberKey(shared.case.number) !== caseNumberKey(local.number) || shared.case.id !== local.id)
    return fault || "The shared record has a different case identity";
  return "";
}

/* Events missing from or changed in the shared copy since the checkpoint, and those it added. */
export function sharedEventDifferences(events, shared, checkpoint) {
  const known = new Map(events.map((e) => [e.id, e])),
    remote = new Map(shared.events.map((e) => [e.id, e]));
  const baseline = new Set(checkpoint?.events || []);
  const removed = [...known].filter(([id]) => !remote.has(id) && (!checkpoint || baseline.has(id)));
  const altered = [...known].filter(([id, e]) => remote.has(id) && stableJSON(e) !== stableJSON(remote.get(id)));
  const added = [...remote].filter(([id]) => !known.has(id));
  return { known, baseline, removed, altered, added };
}

export function languageCatalogCompareSharedCase(
  services,
  local,
  events,
  shared,
  checkpoint,
  unfinished = languageCatalogLocalCaseWork(services, local.id),
) {
  const invalid = sharedIdentityFault(services, local, shared);
  if (invalid) return { kind: "invalid", detail: invalid, fields: [] };
  const { known, baseline, removed, altered, added } = sharedEventDifferences(events, shared, checkpoint);
  if (removed.length || altered.length)
    return { kind: "history-conflict", detail: `${removed.length} locally known event(s) missing; ${altered.length} event(s) changed`, fields: [] };
  const fields = [],
    merged = caseDetails(shared.case),
    a = caseDetails(local),
    b = checkpoint?.case && caseDetails(checkpoint.case);
  mergeComparedCaseFields(fields, merged, a, b);
  const conflict = fields.some((f) => f.localChanged && f.sharedChanged);
  const localEvents = [...known.keys()].filter((id) => !baseline.has(id));
  const remoteDetails = fields.some((f) => f.sharedChanged),
    localDetails = fields.some((f) => f.localChanged);
  const kind = sharedComparisonKind(conflict, added, unfinished, remoteDetails, localDetails, localEvents);
  return {
    kind,
    fields,
    merged,
    added: added.length,
    detail: added.length
      ? `${added.length} new shared history event(s)`
      : conflict
        ? "The same case field changed differently in both copies"
        : kind === "compatible"
          ? "Independent case fields changed in both copies"
          : kind === "shared-only"
            ? "Shared case details changed"
            : "Local changes are retained",
  };
}
