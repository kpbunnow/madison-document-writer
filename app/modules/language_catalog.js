import { workspaceState as workspace } from "./workspace_state.js";
import { editorState as editor } from "./editor_state.js";
import { catalogState as catalog } from "./catalog_state.js";
import { clone, assignOwnData } from "./record_values.js";
import { checkpointFor, eventsFor, kase } from "./writer_queries.js";
import { nowISO } from "./calendar.js";
import {
  preflightViewChanged,
  sharedComparisonNeedsReview,
  sharedPreflightNotice,
  languageCatalogCompareSharedCase,
  languageCatalogReadSharedCase,
  languageCatalogLocalCaseWork,
} from "./language_catalog_compare.js";
import {
  languageCatalogCatalogReview,
  languageCatalogCatalogReplacement,
  languageCatalogCatalogStatus,
  languageCatalogEffectiveCatalog,
  languageCatalogCatalogItem,
  languageCatalogCatalogDraftBlocked,
  languageCatalogCatalogDraftNotice,
  languageCatalogAdoptCatalogReview,
  languageCatalogCatalogSelection,
  languageCatalogCatalogVisible,
  languageCatalogCatalogForm,
  languageCatalogCatalogReplacementOptions,
  languageCatalogCatalogReviewPanel,
} from "./language_catalog_review.js";
import {
  languageCatalogSafetyCaseStatus,
  languageCatalogShowSafety,
  languageCatalogShowHealth,
  languageCatalogInspectLock,
  languageCatalogShowLock,
  languageCatalogSaveWorkflowPrefs,
} from "./language_catalog_status.js";
import {
  languageCatalogSharedChangeModal,
  languageCatalogKeepChangedLocal,
  languageCatalogOpenChangedShared,
  languageCatalogPersistWorkspacePatch,
  languageCatalogResolvedCaseFields,
  languageCatalogFriendlyField,
  languageCatalogConflictControls,
  languageCatalogApplyConflict,
} from "./language_catalog_shared_change.js";

async function languageCatalogPreflightCase(services, cid, action, continuation) {
  const k = kase(cid);
  if (!k.id) return false;
  if (!workspace.CASEDIR || workspace.NEEDGRANT) {
    workspace.PREFLIGHT_NOTICE = "Shared case unavailable; final publication will recheck it.";
    continuation();
    return true;
  }
  const token = ++workspace.PREFLIGHT_SEQ,
    wasScreen = editor.state.screen,
    wasDoc = editor.state.docId,
    wasVisit = editor.state.reinspId;
  let file, comparison;
  try {
    file = await languageCatalogReadSharedCase(services, k);
    comparison = languageCatalogCompareSharedCase(services, k, eventsFor(cid), file, checkpointFor(cid));
  } catch (e) {
    comparison = { kind: e.name === "NotFoundError" ? "missing" : "unavailable", detail: e.message, fields: [] };
  }
  if (token !== workspace.PREFLIGHT_SEQ || !workspace.CASES.some((x) => x.id === cid) || preflightViewChanged(wasScreen, wasDoc, wasVisit))
    return false;
  if (sharedComparisonNeedsReview(services, cid, k, comparison, (...args) => languageCatalogLocalCaseWork(services, ...args))) {
    workspace.PREFLIGHT_CONFLICT = { cid, action, file, comparison, continuation, token };
    editor.state.modal = "shared-change";
    services.render();
    return false;
  }
  if (["shared-only", "compatible"].includes(comparison.kind)) {
    const prior = clone(k),
      checkpoint = clone(checkpointFor(cid) || null);
    Object.keys(k).forEach((key) => delete k[key]);
    assignOwnData(k, comparison.merged);
    services.rememberSaved(k, file);
    if (!(await services.saveDrafts())) {
      Object.keys(k).forEach((key) => delete k[key]);
      assignOwnData(k, prior);
      assignOwnData(workspace.SAVE_CHECKPOINTS, { [cid]: checkpoint });
      workspace.PREFLIGHT_CONFLICT = {
        cid,
        action,
        file,
        comparison: { kind: "unavailable", detail: "Browser storage could not save the merged case", fields: comparison.fields },
        continuation,
        token,
      };
      editor.state.modal = "shared-change";
      services.render();
      return false;
    }
    if (token !== workspace.PREFLIGHT_SEQ || preflightViewChanged(wasScreen, wasDoc, wasVisit)) return false;
  } else if (comparison.kind === "shared-history") {
    if (!services.loadCaseFile(JSON.stringify(file))) {
      workspace.PREFLIGHT_CONFLICT = {
        cid,
        action,
        file,
        comparison: { kind: "invalid", detail: "The shared case could not be loaded", fields: [] },
        continuation,
        token,
      };
      editor.state.modal = "shared-change";
      services.render();
      return false;
    }
  }
  workspace.PREFLIGHT_NOTICE = sharedPreflightNotice(comparison);
  continuation();
  return true;
}

export function createLanguageCatalog(services) {
  let catalogReadSequence = 0;
  async function refreshCatalog() {
    const sequence = ++catalogReadSequence,
      previous = catalog.CATALOG_EVENTS;
    const current = () => sequence === catalogReadSequence && previous === catalog.CATALOG_EVENTS;
    try {
      const events = (await services.helperJSON("/catalog/reviews")).events;
      if (!Array.isArray(events)) throw new Error("Invalid review history");
      if (!current()) return false;
      catalog.CATALOG_EVENTS = events;
      catalog.CATALOG_ERROR = "";
      catalog.CATALOG_VERIFIED = true;
      catalog.CATALOG_FROM_CACHE = false;
      catalog.CATALOG_AT = nowISO();
      try {
        localStorage.setItem("madison-catalog-events-v1", JSON.stringify({ at: catalog.CATALOG_AT, events }));
      } catch {
        catalog.CATALOG_ERROR = "Current reviews verified, but this browser could not cache them for later outages.";
      }
    } catch (e) {
      if (!current()) return false;
      catalog.CATALOG_ERROR = "Review refresh unavailable: " + e.message + ". Last verified: " + (catalog.CATALOG_AT || "none") + ".";
    }
    if (editor.state.screen === "library" || editor.state.picker) services.render();
    return catalog.CATALOG_VERIFIED && !/Review refresh unavailable/.test(catalog.CATALOG_ERROR);
  }

  return {
    catalogReview: (...args) => languageCatalogCatalogReview(services, ...args),
    catalogStatus: (...args) => languageCatalogCatalogStatus(services, ...args),
    effectiveCatalog: (...args) => languageCatalogEffectiveCatalog(services, ...args),
    catalogItem: (...args) => languageCatalogCatalogItem(services, ...args),
    catalogDraftBlocked: (...args) => languageCatalogCatalogDraftBlocked(services, ...args),
    catalogDraftNotice: (...args) => languageCatalogCatalogDraftNotice(services, ...args),
    adoptCatalogReview: (...args) => languageCatalogAdoptCatalogReview(services, ...args),
    catalogSelection: (...args) => languageCatalogCatalogSelection(services, ...args),
    catalogVisible: (...args) => languageCatalogCatalogVisible(services, ...args),
    refreshCatalog,
    catalogForm: (...args) => languageCatalogCatalogForm(services, ...args),
    catalogReplacementOptions: (...args) => languageCatalogCatalogReplacementOptions(services, ...args),
    catalogReviewPanel: (...args) => languageCatalogCatalogReviewPanel(services, ...args),
    compareSharedCase: (...args) => languageCatalogCompareSharedCase(services, ...args),
    preflightCase: (...args) => languageCatalogPreflightCase(services, ...args),
    sharedChangeModal: (...args) => languageCatalogSharedChangeModal(services, ...args),
    keepChangedLocal: (...args) => languageCatalogKeepChangedLocal(services, ...args),
    openChangedShared: (...args) => languageCatalogOpenChangedShared(services, ...args),
    persistWorkspacePatch: (...args) => languageCatalogPersistWorkspacePatch(services, ...args),
    applyConflict: (...args) => languageCatalogApplyConflict(services, ...args),
    safetyCaseStatus: (...args) => languageCatalogSafetyCaseStatus(services, ...args),
    showSafety: (...args) => languageCatalogShowSafety(services, ...args),
    showHealth: (...args) => languageCatalogShowHealth(services, ...args),
    inspectLock: (...args) => languageCatalogInspectLock(services, ...args),
    showLock: (...args) => languageCatalogShowLock(services, ...args),
    saveWorkflowPrefs: (...args) => languageCatalogSaveWorkflowPrefs(services, ...args),
    catalogReplacement: (...args) => languageCatalogCatalogReplacement(services, ...args),
    readSharedCase: (...args) => languageCatalogReadSharedCase(services, ...args),
    localCaseWork: (...args) => languageCatalogLocalCaseWork(services, ...args),
    resolvedCaseFields: (...args) => languageCatalogResolvedCaseFields(services, ...args),
    friendlyField: (...args) => languageCatalogFriendlyField(services, ...args),
    conflictControls: (...args) => languageCatalogConflictControls(services, ...args),
  };
}
