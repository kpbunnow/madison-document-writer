// @ts-check
import { workspaceState as workspace } from "./workspace_state.js";
import { editorState as editor } from "./editor_state.js";
import { localSaveText, updateLocalPresentation } from "./saved_work.js";

/** The services the draft-save controls read, supplied lazily by core.
 * @typedef {{document:Document,app_savedworkContext:()=>import("./saved_work.js").SavedWorkContext,IDB_OK:boolean,
 * clearTimeout:(timer:ReturnType<typeof setTimeout>)=>void,setTimeout:(callback:()=>void,ms:number)=>ReturnType<typeof setTimeout>,
 * saveDrafts:()=>unknown}} DraftSaveServices */
/** @param {DraftSaveServices} services */
export function createDraftSaveControls(services) {
  function updateSaveStatus() {
    const el = services.document.getElementById("save-status");
    if (el) {
      el.textContent = localSaveText(services.app_savedworkContext());
      el.classList.toggle("save-error", !editor.LOCAL_SAVE.ok);
    }
    updateLocalPresentation(services.app_savedworkContext());
  }

  function scheduleDraftSave() {
    workspace.DIRTY = true;
    ++editor.LOCAL_CHANGED;
    if (!services.IDB_OK) {
      editor.LOCAL_SAVE.ok = false;
      updateSaveStatus();
      return;
    }
    if (editor.draftTimer) services.clearTimeout(editor.draftTimer);
    editor.draftTimer = services.setTimeout(() => {
      editor.draftTimer = null;
      services.saveDrafts();
    }, 1500);
  }
  return { updateSaveStatus, scheduleDraftSave };
}
