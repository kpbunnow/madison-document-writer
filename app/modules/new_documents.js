import { editorState as editor } from "./editor_state.js";
/* Core supplies named UI/peer dependencies; construction does not read them. */
import { continuingItemsForVisits } from "./case_projection.js";
import { datedExtension, allItemExtension, specialType } from "./document_rules.js";
import { recordDay } from "../assets/shared.js";

import { doc, reinsp, reinspFor } from "./writer_queries.js";

import { CLICK_TARGETS, newDocRestoreDues, newDocCacheDetails } from "./new_document_rules.js";
import { eligibility } from "./new_document_eligibility.js";
import { newDocSpecialChecks } from "./new_document_readiness.js";
import {
  editCaseAndVisitSelection,
  switchAdministrativeFamily,
  editScopedSpecialField,
  editScopedSpecialItem,
  newDocRefreshControls,
  newDocSpecialBody,
  newDocInvalidateSafety,
  newDocInvalidateItemReview,
  newDocSetSpecialDue,
} from "./new_document_edits.js";
import { CLICK_ACTIONS, scopedChooser, scopedDetails, scopedCreateSpecial, scopedSpecialLifecycle } from "./new_document_scoped.js";
import {
  scopedSaveService,
  scopedReleaseVisit,
  scopedActionPanel,
  scopedCaseAction,
  scopedCaseActionScreen,
  scopedActionScreen,
} from "./new_document_actions.js";

export function initNewDocuments(services) {
  /* R56 usability: an editable authoring-13 Best Interest or Vacancy draft selects its affected items in the items
   table, beside each due date (data-special-item); special.affected remains the source of truth. */
  const rowAffectedSelection = (d) => datedExtension(d) && !allItemExtension(d) && !services.isLocked(d) && !d.correction;
  const day = () => recordDay(today);
  const date = (v) => services.fmtDate(v) || "◯";
  function continuingItems(source, visits = reinspFor(source.caseId)) {
    return continuingItemsForVisits(source, visits);
  }
  const restoreDues = newDocRestoreDues;
  const refreshControls = (el) => newDocRefreshControls(services, el);
  const specialBody = (d) => newDocSpecialBody(services, date, d);
  const specialChecks = (d) => newDocSpecialChecks(services, rowAffectedSelection, day, d);
  const cacheDetails = newDocCacheDetails;
  function editEvent(ev) {
    const el = ev.target,
      d = doc(editor.state.docId),
      r = reinsp(editor.state.reinspId);
    if (editCaseAndVisitSelection(services, refreshControls, el, d, r)) return true;
    if (switchAdministrativeFamily(services, refreshControls, restoreDues, el, d)) return true;
    if (!d || services.isLocked(d) || !specialType(d.type)) return false;
    const s = d.special || (d.special = {});
    if (editScopedSpecialField({ services, refreshControls, restoreDues, specialBody, ev, el, d, s })) return true;
    if (editScopedSpecialItem({ services, refreshControls, restoreDues, invalidateSafety, cacheDetails, el, d, s })) return true;
    if (el.dataset.specialDue) {
      setSpecialDue(
        d,
        d.items.find((x) => String(x.no) === el.dataset.specialDue),
        el.value,
      );
      return true;
    }
    return false;
  }
  const invalidateSafety = newDocInvalidateSafety;
  const invalidateItemReview = newDocInvalidateItemReview;
  const setSpecialDue = (d, item, value) => newDocSetSpecialDue(services, d, item, value);
  function clickEvent(ev) {
    const el = ev.target.closest(CLICK_TARGETS);
    if (!el) return false;
    const action = CLICK_ACTIONS.find(([applies]) => applies(el));
    if (!action) return false;
    action[1]({
      services,
      el,
      restoreDues,
      caseAction: (...args) => scopedCaseAction(nd, ...args),
      saveService: (...args) => scopedSaveService(nd, ...args),
      createSpecial: (...args) => scopedCreateSpecial(nd, ...args),
    });
    return true;
  }
  // Context for the module-level chooser, panel and creation operations below the factory.
  const nd = { services, day, date, rowAffectedSelection, restoreDues, continuingItems };
  return {
    rowAffectedSelection,
    releaseVisit: (...args) => scopedReleaseVisit(nd, ...args),
    continuingItems,
    eligibility,
    specialBody,
    specialChecks,
    setSpecialDue,
    invalidateItemReview,
    details: (...args) => scopedDetails(nd, ...args),
    chooser: (...args) => scopedChooser(nd, ...args),
    createSpecial: (...args) => scopedCreateSpecial(nd, ...args),
    specialLifecycle: (...args) => scopedSpecialLifecycle(nd, ...args),
    actionPanel: (...args) => scopedActionPanel(nd, ...args),
    caseAction: (...args) => scopedCaseAction(nd, ...args),
    caseActionScreen: (...args) => scopedCaseActionScreen(nd, ...args),
    editEvent,
    clickEvent,
    actionScreen: (...args) => scopedActionScreen(nd, ...args),
  };
}
