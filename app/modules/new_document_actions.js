/* Service, release and case-action panels for new documents (moved from new_documents.js in original order). */
import { isEffective, activeRestrictions, ALL_ITEM_EXTENSIONS } from "./document_rules.js";
import { editorState as editor } from "./editor_state.js";
import { html as screen, raw } from "./screen_html.js";
import { e, text, scope } from "./special_document_body.js";
import {
  serviceLatestHTML,
  serviceMethodHTML,
  REFERRED_MESSAGE,
  latestFactualVisit,
  familyVersion,
  requireDated,
  groups,
} from "./new_document_rules.js";
import { doc, recordNow, kase, recordHead, insp, docsFor, originalNotice, docInsp, isReferredCase, draftDocFor, reinsp } from "./writer_queries.js";
import { clone } from "./record_values.js";
import { NEW_TYPES } from "./document_types.js";
import { workspaceState as workspace } from "./workspace_state.js";
import { scopedChooser } from "./new_document_scoped.js";

export function scopedServicePanel(nd, d) {
  const { date } = nd;
  if (d.type !== "nonSummaryAbatement" || d.draft || !isEffective(d)) return "";
  const records = d.serviceRecords || [],
    latest = records[records.length - 1],
    key = "service:" + d.id,
    form = editor.WORK.recordForms[key] || {},
    field = (k, l, type = "text") =>
      screen`<label class="f"><span>${String(l)}</span><input type="${String(type)}" data-service-field="${String(k)}" value="${raw(e(form[k] || ""))}"></label>`;
  return screen`<section class="card no-print"><div class="card-h"><h2>Service and court evidence</h2></div><div class="card-b"><p>Issuance does not establish service or publication. The remedy period is distinct from the order compliance date. Court restrictions and City abatement require separate external decisions.</p>${raw(
    serviceLatestHTML(latest, date),
  )}<fieldset class="grid g2" aria-label="Service evidence" ${raw(editor.state.publicationBusy === d.id ? "disabled" : "")}>${raw(serviceMethodHTML(form))}${raw(field("date", "Actual service / publication date", "date"))}${raw(field("reference", "Supporting record / evidence"))}${raw(field("courtReference", "Court restriction reference (if applicable)"))}</fieldset><button class="btn" ${raw(editor.state.publicationBusy === d.id ? "disabled" : "")} data-save-service="${raw(e(d.id))}">${raw(latest ? "Record corrected / additional evidence" : "Record completed service / publication")}</button></div></section>`;
}

// Service evidence must name an actual method, a real past date no earlier than mailing, and its supporting record.
export function serviceEvidenceIncomplete(services, d, form, day) {
  return (
    !d ||
    !["service", "publication"].includes(form.method) ||
    !services.validISO(form.date) ||
    form.date < d.mailed ||
    form.date > day() ||
    text(form.reference).length < 10
  );
}

export async function scopedSaveService(nd, docId) {
  const { services, day } = nd;
  const d = doc(docId),
    key = "service:" + docId,
    form = editor.WORK.recordForms[key] || {},
    old = (d?.serviceRecords || []).at(-1);
  if (serviceEvidenceIncomplete(services, d, form, day)) {
    services.toast("Enter the actual past service / publication date, method and supporting evidence.");
    return;
  }
  const attempt = {
    id: services.evid(),
    at: recordNow(d.caseId),
    by: kase(d.caseId).inspectorId,
    type: "document.served",
    payload: {
      docId,
      date: form.date,
      method: form.method,
      reference: form.reference,
      courtRestriction: !!text(form.courtReference),
      courtReference: form.courtReference || "",
      replacesService: old?.id || "",
      expectedHead: recordHead(d.caseId),
      lifecycle: 1,
    },
  };
  if (await services.commitRecordAttempt(d.caseId, attempt)) {
    delete editor.WORK.recordForms[key];
    services.saveDrafts();
    services.render();
  }
}

export function scopedReleaseVisit(nd, d) {
  const { services } = nd;
  const s = d.special || {};
  if (d.type !== "noOccupancy" || s.mode !== "release" || s.releaseVisitId !== "external") return null;
  d.releaseVisitIdentity = d.releaseVisitIdentity || services.uid("r");
  s.verifiedReleaseVisitId = d.releaseVisitIdentity;
  return {
    id: d.releaseVisitIdentity,
    caseId: d.caseId,
    sourceDocId: s.releases,
    purpose: "occupancyRelease",
    date: s.releaseInspection,
    time: s.releaseInspectionTime || "",
    inspectorId: s.releaseInspectorId,
    inspector: clone(insp(s.releaseInspectorId)),
    inspectionReference: s.releaseInspectionRef,
    scope: s.scope,
    unit: s.scope === "unit" ? s.unit : "",
    results: {},
    docId: d.id,
  };
}

export function scopedActionPanel(nd, d) {
  const { services } = nd;
  if (services.snow.is(d)) return "";
  if (d.draft) return "";
  const restrictions = activeRestrictions(docsFor(d.caseId));
  return screen`${raw(scopedServicePanel(nd, d))}<section class="card no-print"><div class="card-b">${raw(
    restrictions.length
      ? screen`<p class="r26-restriction"><strong>Continuing No Occupancy restriction:</strong> ${raw(restrictions.map((x) => e(scope(x, x.special))).join("; "))}. Compliance and extension letters do not release it.</p>`
      : "",
  )}${raw(
    d.initialAction && !originalNotice(d.caseId) && isEffective(d)
      ? screen`<button class="btn" data-initial-notice="${raw(e(d.id))}">Create Official Notice from this initial inspection</button>`
      : "",
  )}${raw(
    d.fromReinspId && isEffective(d)
      ? screen`<button class="btn" data-another-action="${raw(e(d.fromReinspId))}">Add another document for this inspection</button>`
      : "",
  )}${raw(
    isEffective(d)
      ? screen`<button class="btn" data-case-action="${raw(e(d.caseId))}">Create a scoped order / administrative letter from current case facts</button>`
      : "",
  )}</div></section>`;
}

export function scopedFactualFields(services, cid, src, factual) {
  return {
    fromDocId: src.id,
    expectedHead: recordHead(cid),
    factualVisitId: factual?.id || "",
    inspectorId: factual?.inspectorId || docInsp(src).id,
    inspDate: factual?.date || services.inspAt(src).date,
    inspTime: factual?.time || services.inspAt(src).time,
  };
}

// The refusal shown for a case-level action, or "" when it may be prepared.
export function scopedCaseActionRefusal(services, cid, type) {
  if (services.snow.isCase(kase(cid))) return "Snow cases offer only the snow citation. Import a new inspection or correct the issued citation.";
  if (type && isReferredCase(cid)) return REFERRED_MESSAGE;
  return "";
}

export function scopedCaseAction(nd, cid, type) {
  const { services, day, restoreDues, continuingItems } = nd;
  const refusal = scopedCaseActionRefusal(services, cid, type);
  if (refusal) {
    services.toast(refusal);
    return null;
  }
  if (!type) {
    editor.WORK.currentAction = { cid, type: "", group: "" };
    editor.state.screen = "caseactions";
    services.saveDrafts();
    services.render();
    return;
  }
  const pending = draftDocFor(cid);
  if (pending) {
    editor.state.docId = pending.id;
    editor.state.screen = "write";
    services.render();
    return;
  }
  const src = services.sourceDocFor(cid) || docsFor(cid).find(isEffective);
  if (!src) return;
  editor.state.modal = null;
  editor.state.screen = "write";
  const factual = latestFactualVisit(cid, src);
  const d = {
    id: services.uid("d"),
    caseId: cid,
    type,
    draft: true,
    status: "Draft",
    created: day(),
    mailed: "",
    cc: "",
    cits: {},
    authoringVersion: familyVersion(type),
    // Scoped orders retain authoring 13, so their version alone cannot date this new draft.
    // Seed current family defaults without upgrading any pre-existing draft's cached formats.
    authoringCache: Object.fromEntries(NEW_TYPES.map((family) => [family.id, familyVersion(family.id)])),
    administrativeAction: true,
    ...scopedFactualFields(services, cid, src, factual),
    special: requireDated(type, { originalDues: Object.fromEntries(src.items.map((i) => [i.no, i.due || ""])) }, ALL_ITEM_EXTENSIONS),
    items: continuingItems(src).map((i) => ({ ...clone(i), id: services.uid("x"), srcItemId: i.id, cite: false })),
  };
  if (familyVersion(type) === ALL_ITEM_EXTENSIONS) restoreDues(d);
  workspace.DOCS.unshift(d);
  editor.state.docId = d.id;
  services.saveDrafts();
  services.render();
}

export function scopedCaseActionScreen(nd) {
  const { services } = nd;
  const choice = editor.WORK.currentAction || {},
    k = kase(choice.cid),
    referred = isReferredCase(choice.cid),
    closed = services.sourceDocFor(choice.cid)?.type === "compliance";
  const why = (t) => (t.effect === "items" && closed ? "The case’s violations are complete." : "");
  if (referred)
    return services.shell(
      k.address || "Current case action",
      k.number || "",
      '<button class="btn" data-nav="cases">Workspace</button>',
      screen`<section class="card no-print r26-chooser"><div class="card-h"><h2>Choose next action from current case facts</h2></div><div class="card-b"><p>${raw(e(REFERRED_MESSAGE))} Import a CA Reinspection to write them.</p></div></section>`,
    );
  return services.shell(
    k.address || "Current case action",
    k.number || "",
    '<button class="btn" data-nav="cases">Workspace</button>',
    screen`<section class="card no-print r26-chooser"><div class="card-h"><h2>Choose next action from current case facts</h2></div><div class="card-b"><p>Administrative letters cite the actual existing inspection. New observations require a real recorded inspection. Existing restrictions continue until a documented release.</p><fieldset><legend>Action group</legend><div class="r26-groups">${raw(
      groups
        .filter((g) => g[0] !== "compliance")
        .map(
          ([v, l]) =>
            screen`<label class="r26-choice"><input type="radio" name="case-action-group" data-case-action-group="${String(v)}" ${raw(choice.group === v ? "checked" : "")}> ${String(l)}</label>`,
        )
        .join(""),
    )}</div></fieldset>${raw(
      choice.group
        ? screen`<fieldset><legend>Document</legend>${raw(
            NEW_TYPES.filter((t) => t.group === choice.group)
              .map(
                (t) =>
                  screen`<label class="r26-choice"><input type="radio" name="case-action-type" data-case-action-type="${String(t.id)}" ${raw(choice.type === t.id ? "checked" : "")} ${raw(why(t) ? "disabled" : "")}><span>${raw(e(t.label))}${raw(why(t) ? screen`<small>${raw(e(why(t)))}</small>` : "")}</span></label>`,
              )
              .join(""),
          )}</fieldset>`
        : "",
    )}<button class="btn btn-primary" data-create-case-action ${raw(!choice.type ? "disabled" : "")}>Create draft</button></div></section>`,
  );
}

export function scopedActionScreen(nd) {
  const { services, date } = nd;
  const r = reinsp(editor.state.reinspId);
  return r
    ? services.shell(
        "Add document for this inspection",
        kase(r.caseId).number + " · " + date(r.date),
        '<button class="btn" data-nav="cases">Workspace</button>',
        scopedChooser(nd, r),
      )
    : services.screenCases();
}
