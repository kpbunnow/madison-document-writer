// Editor event registration: blanks, pointer reordering, keys, group focus, date picker, plain paste and review commands.
import { registerEventOnce } from "./event_registration.js";
import { blankKey } from "./editor_events_input.js";
import { editorState as editor } from "./editor_state.js";
import { doc } from "./writer_queries.js";
import { workspaceState as workspace } from "./workspace_state.js";

// Selecting a fill-in bubble focuses it; typing then replaces it (document_feedback.js).
export function editorRegisterBlankClicks(services, target = document) {
  return registerEventOnce(target, "editor.registerBlankClicks", "click", (e) => {
    const el = e.target.closest(".blank-edit");
    if (el) {
      e.preventDefault();
      services.ui.fillBlank(el);
    }
  });
}

export function editorRegisterBlankKeys(services, target = document) {
  return registerEventOnce(target, "editor.registerBlankKeys", "keydown", (e) => blankKey(services, e));
}

export function editorRegisterPointerStart(target = document) {
  return registerEventOnce(target, "editor.registerPointerStart", "pointerdown", (e) => {
    const g = e.target.closest && e.target.closest("[data-grip]");
    if (!g) return;
    const tr = g.closest("tr");
    if (!tr) return;
    e.preventDefault();
    // Recovery/replacement or a repaint abandons this gesture; its old rows cannot edit new work.
    editor.dragging = { tr: tr, body: tr.parentNode, document: doc(editor.state.docId) };
    tr.classList.add("dragging");
    try {
      g.setPointerCapture(e.pointerId);
    } catch {
      /* Pointer capture is optional; ordinary pointer movement still supports this interaction. */
    }
  });
}

export function editorRegisterPointerMove(target = document) {
  return registerEventOnce(target, "editor.registerPointerMove", "pointermove", (e) => {
    if (!editor.dragging) return;
    const rows = Array.prototype.slice.call(editor.dragging.body.querySelectorAll("tr[data-row]"));
    for (let n = 0; n < rows.length; n++) {
      const r = rows[n];
      if (r === editor.dragging.tr) continue;
      const b = r.getBoundingClientRect();
      if (e.clientY >= b.top && e.clientY <= b.bottom) {
        editor.dragging.body.insertBefore(editor.dragging.tr, e.clientY < b.top + b.height / 2 ? r : r.nextSibling);
        break;
      }
    }
  });
}

export function editorRegisterPointerEnd(services, target = document) {
  return registerEventOnce(target, "editor.registerPointerEnd", "pointerup", () => {
    if (!editor.dragging) return;
    const drag = editor.dragging,
      body = drag.body;
    drag.tr.classList.remove("dragging");
    editor.dragging = null;
    const d = doc(editor.state.docId);
    if (!d || d !== drag.document || !body.isConnected || !services.actions.structEditable(d)) return;
    const order = Array.prototype.slice.call(body.querySelectorAll("tr[data-row]")).map((r) => r.getAttribute("data-row"));
    d.items.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    services.actions.renumber(d);
    workspace.DIRTY = true;
    services.ui.refreshSheet();
  });
}

export function editorRegisterPointerCancel(services, target = document) {
  return registerEventOnce(target, "editor.registerPointerCancel", "pointercancel", () => {
    if (editor.dragging) {
      editor.dragging.tr.classList.remove("dragging");
      editor.dragging = null;
      services.ui.refreshSheet();
    }
  });
}

export function editorRegisterReorderKeys(services, target = document) {
  return registerEventOnce(target, "editor.registerReorderKeys", "keydown", (e) => {
    const grip = e.target.closest?.("[data-grip]");
    if (!grip || !["ArrowUp", "ArrowDown"].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    services.actions.moveItem(grip.dataset.grip, e.key === "ArrowUp" ? "up" : "down", true);
  });
}

export function editorRegisterGroupFocus(target = document) {
  return registerEventOnce(target, "editor.registerGroupFocus", "focusin", (e) => {
    if (e.target.dataset && e.target.dataset.field === "group") editor.groupOld = e.target.innerText.trim();
  });
}

export function editorRegisterDatePicker(target = document) {
  return registerEventOnce(target, "editor.registerDatePicker", "click", (e) => {
    const el = e.target.closest && e.target.closest(".hdr-in");
    if (!el || el.disabled) return;
    if (typeof el.showPicker === "function") {
      try {
        el.showPicker();
      } catch {
        /* The browser can refuse its optional picker; typed dates remain available. */
      }
    }
  });
}

export function editorRegisterPlainPaste(services, target = document) {
  return registerEventOnce(target, "editor.registerPlainPaste", "paste", (e) => {
    const el = e.target.closest && e.target.closest("[contenteditable]");
    if (!el) return;
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData("text/plain"),
      blank = e.target.closest(".blank-edit");
    if (blank) services.ui.fillBlank(blank, text);
    else document.execCommand("insertText", false, text);
  });
}

export function editorRegisterReviewCommands(services, target = document) {
  return registerEventOnce(target, "editor.registerReviewCommands", "click", (e) => {
    const button = e.target.closest("[data-editor-review],[data-editor-command],[data-open-checklist]");
    if (!button) return;
    e.preventDefault();
    services.actions.captureWork();
    if (button.matches("[data-editor-review],[data-open-checklist]")) {
      // R59: one Review dialog; it lists the current checks() each time it opens and returns focus on close.
      if (!doc(editor.state.docId)) return;
      editor.state.picker = false;
      editor.state.modal = "review";
      services.ui.render();
      return;
    }
    const target = document.getElementById(button.dataset.editorCommand);
    if (target && !target.disabled) {
      button.disabled = true;
      target.click();
    }
  });
}
