/* Editor event ownership. Construction is inert; core registers at the original startup positions. */
import { registerEventOnce } from "./event_registration.js";
import { onDocumentInput, onDocumentChange } from "./editor_events_input.js";
import {
  editorRegisterBlankClicks,
  editorRegisterBlankKeys,
  editorRegisterPointerStart,
  editorRegisterPointerMove,
  editorRegisterPointerEnd,
  editorRegisterPointerCancel,
  editorRegisterReorderKeys,
  editorRegisterGroupFocus,
  editorRegisterDatePicker,
  editorRegisterPlainPaste,
  editorRegisterReviewCommands,
} from "./editor_events_register.js";
import {
  editorOpenDocument,
  editorNewNotice,
  editorDeleteItem,
  editorMoveItem,
  editorToggleGroup,
  editorToggleAbatement,
  editorOpenOriginal,
  editorPrintDocument,
  editorReviewDocument,
  editorFinalizeDocument,
} from "./editor_events_actions.js";
export function createEditorEvents(services) {
  function registerDocumentInput(target = document) {
    return registerEventOnce(target, "editor.registerDocumentInput", "input", (e) => onDocumentInput(services, e));
  }
  function registerDocumentChange(target = document) {
    return registerEventOnce(target, "editor.registerDocumentChange", "change", (e) => onDocumentChange(services, e));
  }
  return {
    registerBlankClicks: (target) => editorRegisterBlankClicks(services, target),
    registerBlankKeys: (target) => editorRegisterBlankKeys(services, target),
    registerPointerStart: (target) => editorRegisterPointerStart(target),
    registerPointerMove: (target) => editorRegisterPointerMove(target),
    registerPointerEnd: (target) => editorRegisterPointerEnd(services, target),
    registerPointerCancel: (target) => editorRegisterPointerCancel(services, target),
    registerReorderKeys: (target) => editorRegisterReorderKeys(services, target),
    registerGroupFocus: (target) => editorRegisterGroupFocus(target),
    registerDatePicker: (target) => editorRegisterDatePicker(target),
    registerPlainPaste: (target) => editorRegisterPlainPaste(services, target),
    registerReviewCommands: (target) => editorRegisterReviewCommands(services, target),
    openDocument: (t) => editorOpenDocument(services, t),
    newNotice: (t) => editorNewNotice(services, t),
    deleteItem: (d, t) => editorDeleteItem(services, d, t),
    moveItem: (t) => editorMoveItem(services, t),
    toggleGroup: (d, t) => editorToggleGroup(services, d, t),
    toggleAbatement: (d, t) => editorToggleAbatement(services, d, t),
    openOriginal: (d) => editorOpenOriginal(services, d),
    printDocument: (d) => editorPrintDocument(services, d),
    reviewDocument: (d) => editorReviewDocument(services, d),
    finalizeDocument: (d, t) => editorFinalizeDocument(services, d, t),
    registerDocumentInput,
    registerDocumentChange,
  };
}
