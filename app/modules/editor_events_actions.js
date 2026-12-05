// Editor actions: open, new notice, item delete/move/group/abatement, original, print, review and finalize.
import { doc, draftDocFor, docsFor, docCase, kase } from "./writer_queries.js";
import { editorState as editor } from "./editor_state.js";
import { itemLibraryKey } from "./document_rules.js";
import { clone } from "./record_values.js";
import { workspaceState as workspace } from "./workspace_state.js";
import { emailList } from "./mailing_rules.js";

export function editorOpenDocument(services, t) {
  const id = t.dataset.open,
    d = doc(id);
  if (!d) return;
  services.actions.preflightCase(d.caseId, "document", () => {
    editor.state.docId = id;
    editor.state.screen = "write";
    services.ui.render();
    window.scrollTo(0, 0);
  });
  return;
}

export function editorNewNotice(services, t) {
  const dd = draftDocFor(t.dataset.new);
  if (dd) {
    services.actions.preflightCase(dd.caseId, "document draft", () => {
      editor.state.docId = dd.id;
      editor.state.screen = "write";
      services.ui.render();
    });
    return;
  }
  if (docsFor(t.dataset.new).length) {
    services.ui.toast("This case already has an official notice");
    return;
  }
  const cid = t.dataset.new;
  services.actions.preflightCase(cid, "new notice", () => services.actions.newDoc(cid, "notice"));
  return;
}

export function editorDeleteItem(services, d, t) {
  if (!services.actions.structEditable(d)) {
    services.ui.toast("This notice has been issued — its items are fixed");
    return;
  }
  const ix = d.items.findIndex((i) => i.id === t.dataset.del);
  if (ix < 0) return;
  const gone = d.items.splice(ix, 1)[0];
  if (itemLibraryKey(gone)) {
    d.selectionCache = d.selectionCache || {};
    d.selectionCache[itemLibraryKey(gone)] = clone(gone);
  }
  services.actions.renumber(d);
  workspace.DIRTY = true;
  services.ui.refreshSheet();
  services.ui.toastUndo("Removed item — " + (gone.title || "untitled"), () => {
    if (!d.items.some((i) => i.id === gone.id)) {
      d.items.splice(ix, 0, gone);
      services.actions.renumber(d);
      workspace.DIRTY = true;
      services.actions.saveDrafts();
      services.ui.refreshSheet();
    }
  });
  return;
}

export function editorMoveItem(services, t) {
  services.actions.moveItem(t.dataset.move, t.dataset.direction);
  return;
}

export function editorToggleGroup(services, d, t) {
  if (!services.actions.structEditable(d)) return;
  const it = d.items.find((i) => i.id === t.dataset.grpbtn);
  if (!it) return;
  it.group = it.group ? "" : "GENERAL EXTERIOR";
  services.ui.refreshSheet();
  if (it.group) {
    const h = document.querySelector('[data-field="group"][data-id="' + it.id + '"]');
    if (h) {
      h.focus();
      const r = document.createRange();
      r.selectNodeContents(h);
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
    }
  }
  return;
}

export function editorToggleAbatement(services, d, t) {
  if (services.actions.isLocked(d) || d.type !== "notice") return;
  const it = d.items.find((i) => i.id === t.dataset.abate);
  if (!it || it.done) return;
  it.abate = !it.abate;
  t.dataset.on = it.abate ? 1 : 0;
  t.textContent = it.abate ? "Y" : "N";
  workspace.DIRTY = true;
  services.actions.scheduleDraftSave();
  return;
}

export function editorOpenOriginal(services, d) {
  services.actions.openIssuedCopy(d);
  return;
}

export function editorPrintDocument(services, d) {
  if (d.pendingAmendment) {
    services.ui.toast("Confirm the pending save before distributing this document.");
    return;
  }
  if (!d.draft) services.actions.openIssuedCopy(d);
  else services.actions.printNotice(services.actions.printJob(d));
  return;
}

export function editorReviewDocument(services, d) {
  if (services.actions.isLocked(d)) {
    services.ui.toast("This document has already been issued");
    return;
  }
  if (workspace.CASEDIR && workspace.NEEDGRANT) services.actions.grantCaseFolder(true); // reconnect while the click still counts
  editor.state.picker = false;
  editor.state.modal = "final";
  services.ui.render();
  services.actions.refreshCatalog();
  return;
}

export function editorFinalizeDocument(services, d, t) {
  // a document with an open check never gets issued, whatever the click path
  if (!d || !d.draft || t.disabled || editor.AMENDMENT_BUSY || editor.state.publicationBusy) return;
  const mailedEl = document.getElementById("fin-mailed");
  if (mailedEl) services.actions.initialCitations.mailed(d, mailedEl.value);
  if (d.correction) {
    d.correction.reviewed = !!(document.getElementById("correction-reviewed") || {}).checked;
    if (!d.correction.reviewed) {
      services.ui.toast("Review and confirm the listed changes.");
      return;
    }
  }
  if (services.actions.blockers(d).length) {
    services.ui.toast("Clear the outstanding checks before finalizing");
    return;
  }
  if (d.correction) {
    const list = emailList(docCase(d)).filter((e) => String(e?.addr || "").trim());
    const picked = list.filter((_, ix) => {
      const b = document.querySelector('[data-finsend="' + ix + '"]');
      return b && b.checked;
    });
    d.emailedTo = picked.map((e) => ({ addr: e.addr, kind: e.kind || "Other" }));
    services.actions.issueCorrection(d);
    return;
  }
  // ask for folder permission here, on the click itself, while the browser
  // still counts it as one; asking later gets refused without explanation
  // record who it goes to before it is frozen, so the filed copy, the
  // attachment and the record all say the same thing
  const list = emailList(kase(d.caseId)).filter((e) => String(e?.addr || "").trim());
  const picked = list.filter((_, ix) => {
    const b = document.querySelector('[data-finsend="' + ix + '"]');
    return b && b.checked;
  });
  editor.state.emailOnIssue = picked.length > 0;
  d.emailedTo = picked.map((e) => ({ addr: e.addr, kind: e.kind || "Other" }));
  // R59: one submission; publishDocument also refuses a second concurrent issuance of the same draft.
  t.disabled = true;
  if (workspace.CASEDIR && workspace.NEEDGRANT) {
    services.actions.grantCaseFolder(true).then(() => services.actions.runFinalize(d));
    return;
  }
  services.actions.runFinalize(d);
  return;
}
