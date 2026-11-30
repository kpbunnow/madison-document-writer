/* Reinspection worksheet walkthrough, filter, progress and verdict presentation; reads editor display state only, owns no records or services. */
import { ocOf } from "./document_rules.js";
import { editorState as editor } from "./editor_state.js";
import { citationOnlyItem } from "./citation_disposition.js";
import { html, raw } from "./screen_html.js";
import { doc } from "./writer_queries.js";
import { DOC_TYPES, OUTCOMES } from "./document_types.js";
import { daysBetween } from "./calendar.js";

function worksheetItemShown({ r, it }) {
  const oc = ocOf(r, it.id);
  if (editor.state.riFilter === "corrected") return oc === "corrected";
  if (editor.state.riFilter === "open") return !citationOnlyItem(it) && oc && oc !== "corrected" && oc !== "withdrawn";
  if (editor.state.riFilter === "todo") return !oc;
  return true;
}

const worksheetNoteLabel = (oc, open) => (oc === "noaccess" ? "Access attempt and observations" : "Notes " + (open ? "" : "(optional)"));

function worksheetNoAccessHint(oc) {
  return oc === "noaccess"
    ? html`<span class="hint">Describe the access attempted, contact made and areas you could not inspect. No access is not a finding of compliance.</span>`
    : "";
}

function worksheetCiteHTML({ open, r, res, it, lock }) {
  return open && (r.importRule?.cite || res.cite)
    ? html`<label class="ri-cite"><input type="checkbox" data-ricite="${it.id}" ${res.cite ? "checked" : ""} ${lock ? "disabled" : ""}>
        <span>Issue a citation for this item</span></label>`
    : "";
}

function worksheetWalkCopyHTML({ walkOn, src, left, next }) {
  return walkOn
    ? editor.state.riWalkStage === "details"
      ? html`Complete item ${src.items.find((i) => i.id === editor.state.riWalkItem)?.no || ""} details, then choose Next item. ${left} without outcomes.`
      : next
        ? html`Next: item ${next.no || String(src.items.indexOf(next) + 1)} of ${src.items.length} · ${left} left to result.`
        : "All items have a result. Review the dates, notes and due dates before creating a document."
    : "Every item is shown. Choose One item at a time to bring the next unanswered item into focus.";
}

function worksheetWalkStepsHTML({ walkOn, walkSteps, walkStep }) {
  return walkOn
    ? html`<ol class="ri-walk-steps" aria-label="One item at a time steps">${raw(
        walkSteps
          .map(
            (label, ix) =>
              html`<li data-walk-step="${ix + 1}"${raw(walkStep === ix + 1 ? html` aria-current="step" class="current"` : "")}>${label}</li>`,
          )
          .join(""),
      )}</ol>`
    : "";
}

function worksheetWalkModesHTML(walkOn) {
  return html`<div class="ri-walk-modes" role="group" aria-label="How to review items"><button type="button" class="btn btn-sm ${walkOn ? "" : "btn-primary"}" data-riwalk="off" aria-pressed="${walkOn ? "false" : "true"}">Review all items</button><button type="button" class="btn btn-sm ${walkOn ? "btn-primary" : ""}" data-riwalk="on" aria-pressed="${walkOn ? "true" : "false"}">One item at a time</button></div>`;
}

function worksheetWalkModeHTML(walkOn) {
  return html`<label class="f"><span>After an outcome</span><select id="ri-walk-mode" ${walkOn ? "" : "disabled"}><option value="quick" ${editor.state.riWalkMode === "quick" ? "selected" : ""}>Go to next unanswered item</option><option value="details" ${editor.state.riWalkMode === "details" ? "selected" : ""}>Complete details first</option></select></label>`;
}

const worksheetHasUnfinishedDetails = ({ src, editableWalkItem, r, walkItemReady }) =>
  src.items.some((it) => editableWalkItem(r, it.id) && (!walkItemReady(r, it.id) || editor.state.riWalkSkipped.includes(it.id)));

function worksheetWalkButtonsHTML({ walkOn, src, editableWalkItem, r, walkItemReady }) {
  if (!walkOn) return "\n    \n    \n    ";
  return (
    html`<button class="btn btn-sm" data-riwalk-prev>Previous item</button>` +
    "\n    " +
    (editor.state.riWalkStage === "details"
      ? html`<button class="btn btn-primary btn-sm" data-riwalk-next>Next item</button><button class="btn btn-sm" data-riwalk-skip>Skip for now</button>`
      : "") +
    "\n    " +
    (worksheetHasUnfinishedDetails({ src, editableWalkItem, r, walkItemReady })
      ? html`<button class="btn btn-sm" data-riwalk-return>Return to unfinished details</button>`
      : "") +
    "\n    " +
    (editor.state.riWalkUndo
      ? html`<button class="btn btn-sm" data-riwalk-undo title="Undo the last walk-through result (U)">Undo last result <kbd>U</kbd></button>`
      : "")
  );
}

function worksheetWalkPanelHTML({ readOnly, walkOn, src, left, next, walkSteps, walkStep, editableWalkItem, r, walkItemReady, walkKeys }) {
  return !readOnly
    ? html`<div class="ri-walk-panel ${walkOn ? "active" : ""}" role="group" aria-label="Reinspection review mode">
    ${raw(worksheetWalkModesHTML(walkOn))}
    <div class="ri-walk-copy"><strong>${walkOn ? "One item at a time" : "Review all items"}</strong>
      <span aria-live="polite">${raw(worksheetWalkCopyHTML({ walkOn, src, left, next }))}</span>
    </div>
    ${raw(worksheetWalkStepsHTML({ walkOn, walkSteps, walkStep }))}
    ${raw(worksheetWalkModeHTML(walkOn))}
    ${raw(worksheetWalkButtonsHTML({ walkOn, src, editableWalkItem, r, walkItemReady }))}
    <details class="ri-walk-tips"><summary>Keyboard shortcuts and tips</summary><p>In One item at a time: ${raw(walkKeys)}.</p><p>Shortcuts are ignored while typing in a field. Nothing is recorded until you choose an outcome; follow-up choices stay limited to those the imported inspection result permits.</p><p>After an outcome: Go to next unanswered item moves on at once; Complete details first keeps the item open for its date, notes and any new due date.</p></details>
  </div>`
    : "";
}

function worksheetProgressHTML({ recorded, activeCount, left, withdrawn }) {
  return (
    html`<div class="ri-progress" role="status"><strong>${recorded} of ${activeCount} active items have a result</strong>` +
    html`<span>${left} unresolved${withdrawn ? " · " + withdrawn + " withdrawn (excluded)" : ""}. Previously cleared items remain carried forward.</span>` +
    html`<progress value="${recorded}" max="${activeCount || 1}" aria-label="Active items with a result"></progress></div>\n       `
  );
}

const worksheetWalkLock = (attribute) => (editor.state.riWalk ? attribute : "");

function worksheetFiltersHTML({ done, open, left, cited, src }) {
  return (
    html`<div class="ri-sum" ${worksheetWalkLock("hidden")}>\n         ` +
    html`<button class="cchip ${done ? "good" : ""}" data-rifilter="corrected" aria-pressed="${editor.state.riFilter === "corrected"}" ${worksheetWalkLock("disabled")}>${done} corrected</button>\n         ` +
    html`<button class="cchip ${open ? "bad" : ""}" data-rifilter="open" aria-pressed="${editor.state.riFilter === "open"}" ${worksheetWalkLock("disabled")}>${open} outstanding</button>\n         ` +
    (left
      ? html`<button class="cchip" data-rifilter="todo" aria-pressed="${editor.state.riFilter === "todo"}" ${worksheetWalkLock("disabled")}>${left} not yet resulted</button>`
      : "") +
    html`\n         ` +
    (cited.length ? html`<span class="cchip bad">${cited.length} to cite</span>` : "") +
    html`\n         ` +
    (editor.state.riFilter ? html`<button class="lnk" data-rifilter="" ${worksheetWalkLock("disabled")}>Show all ${src.items.length}</button>` : "") +
    html`\n       </div>\n       `
  );
}

function worksheetItemsHeading(left, rowsShown, src) {
  if (editor.state.riWalk && editor.state.riWalkItem)
    return "Current item · " + (left ? "next unresolved remains in order" : "reviewing recorded details");
  return editor.state.riFilter ? rowsShown + " of " + src.items.length + " items" : "Review all " + src.items.length + " items";
}

const worksheetDueIntent = (r) => !r.followupIntent || ["undecided", "extension", "bestInterestExtension", "citation"].includes(r.followupIntent);

// One step for the items with no result yet; any that differ are then changed one by one.
const BATCH_BUTTONS =
  '<div class="ri-batch" role="group" aria-label="Mark every item without a result"><span>Mark the rest:</span><button type="button" class="btn btn-sm" data-ri-batch="corrected">All corrected</button><button type="button" class="btn btn-sm" data-ri-batch="none">All no change</button></div>';

const worksheetPlural = (n, one, many) => (n === 1 ? one : many);

function worksheetClosedVerdict(r, open) {
  const nd = doc(r.docId),
    ndl = (DOC_TYPES.find((t) => t.id === (nd || {}).type) || {}).label || "follow-up";
  return html`<div class="banner ok"><div><strong>${doc(r.docId) && doc(r.docId).draft ? "A follow-up document is being drafted." : "This reinspection is finished."}</strong> ${ndl} written from ${open} outstanding item${worksheetPlural(open, "", "s")}. Compatible additional scoped actions can use this same inspection.</div></div>`;
}

function worksheetOpenVerdict({ r, open, srcLabel, done, referred }) {
  return html`<div class="banner info"><div><strong>${open} item${worksheetPlural(open, "", "s")} carr${worksheetPlural(open, "ies", "y")} forward${done ? ", " + done + " corrected" : ""}.</strong> ${raw(worksheetFollowupExplanation({ referred, r }))} Item numbers stay as they are on the ${srcLabel.toLowerCase()}.</div></div>`;
}

function worksheetVerdictHTML({ closed, r, open, left, src, srcLabel, badDue, done, referred }) {
  if (closed) return worksheetClosedVerdict(r, open);
  if (left)
    return html`<div class="banner info"><div><strong>${left} item${worksheetPlural(left, "", "s")} still to result.</strong> Every item on the ${srcLabel.toLowerCase()} needs an outcome before you create a draft.${raw(editor.state.riWalk ? "" : BATCH_BUTTONS)}</div></div>`;
  if (!open && src.items.some((it) => !it.withdrawn && citationOnlyItem(it)))
    return html`<div class="banner ok"><div><strong>All items requiring follow-up were corrected.</strong> Write the compliance letter to close the remaining case work. Items closed by the initial citation are not marked corrected.</div></div>`;
  if (!open)
    return html`<div class="banner ok"><div><strong>Everything on this ${srcLabel.toLowerCase()} was corrected.</strong> Write the compliance letter to tell the owner the case is closed. It records the visit and carries the date each item was met.</div></div>`;
  if (badDue.length && ["extension", "bestInterestExtension", "citation"].includes(r.followupIntent))
    return html`<div class="banner warn"><div><strong>${badDue.length} outstanding item${worksheetPlural(badDue.length, "", "s")} need${worksheetPlural(badDue.length, "s", "")} a due date in the future.</strong> Set one on each item that was not corrected &mdash; unless you are referring the case for prosecution, which sets no new date.</div></div>`;
  return worksheetOpenVerdict({ r, open, srcLabel, done, referred });
}

const worksheetWalkCurrent = (readOnly, it) => !readOnly && editor.state.riWalk && editor.state.riWalkItem === it.id;
const worksheetWalkHidden = (readOnly, walkCurrent) => !readOnly && editor.state.riWalk && editor.state.riWalkItem && !walkCurrent;
const worksheetOutcomeOpen = (oc) => oc && oc !== "corrected" && oc !== "withdrawn";

function worksheetItemContext({ src, it, r, readOnly, dueCheck }) {
  const ix = src.items.indexOf(it);
  const res = r.results[it.id] || {},
    oc = res.oc || "";
  const walkCurrent = worksheetWalkCurrent(readOnly, it);
  const late = it.due && daysBetween(it.due, r.date) > 0;
  const open = !citationOnlyItem(it) && worksheetOutcomeOpen(oc);
  const carried = !!res.carried,
    lock = readOnly || carried;
  const dc = open ? dueCheck(res.due, r.date) : null;
  const walkHidden = worksheetWalkHidden(readOnly, walkCurrent);
  return { ix, res, oc, walkCurrent, late, open, carried, lock, dc, walkHidden };
}

function worksheetWalkHTML({ r, readOnly, src, left, next, editableWalkItem, walkItemReady }) {
  const walkOn = editor.state.riWalk;
  const walkStep = !walkOn
    ? 0
    : !editor.state.riWalkItem
      ? 4
      : editor.state.riWalkStage === "details"
        ? walkItemReady(r, editor.state.riWalkItem)
          ? 3
          : 2
        : 1;
  const walkSteps = ["Record the outcome", "Complete required details", "Continue to the next item", "Review the inspection and permitted follow-up"];
  const walkKeys = OUTCOMES.map((o, ix) => html`<kbd>${ix + 1}</kbd> ${o.label}`).join(" · ") + " · <kbd>U</kbd> Undo the last outcome";
  const walkPanel = worksheetWalkPanelHTML({
    readOnly,
    walkOn,
    src,
    left,
    next,
    walkSteps,
    walkStep,
    editableWalkItem,
    r,
    walkItemReady,
    walkKeys,
  });
  return walkPanel;
}

function worksheetFollowupExplanation({ referred, r }) {
  return referred
    ? html`This case is with the City Attorney, so the only documents left are an updated referral or, once everything is put right, a compliance letter. Extensions and citations are no longer the division&rsquo;s to give.`
    : r.importRule
      ? html`The Accela status ${r.importRule.status} sets the next document: ${r.importRule.label}.${r.importRule.cite ? " Tick the items you are citing." : ""}${r.importRule.allCorrected ? " Every item must be marked Corrected." : ""}`
      : html`Choose the next action: an extension to allow more time, a referral to send the case to the City Attorney, or a citation. Citations are at your discretion for any item past its due date — tick the items you are citing.`;
}

export {
  worksheetItemShown,
  worksheetNoteLabel,
  worksheetNoAccessHint,
  worksheetCiteHTML,
  worksheetProgressHTML,
  worksheetFiltersHTML,
  worksheetItemsHeading,
  worksheetDueIntent,
  worksheetVerdictHTML,
  worksheetItemContext,
  worksheetWalkHTML,
};
