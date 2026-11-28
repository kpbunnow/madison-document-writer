import { startupState as startup } from "./startup_state.js";
import { workspaceState as workspace } from "./workspace_state.js";
/* Core supplies named UI/peer dependencies; construction does not read them. */

import { stableJSON } from "./record_values.js";

import { docCase } from "./writer_queries.js";
import { esc as dep_esc } from "./presentation_format.js";
import { itemLibraryKey } from "./document_rules.js";
import { canonicalOrdinance, cents, refreshDraftPricing, resolveCitationAmount, tierOrdinal } from "./citation_policy.js";
import { html, raw } from "./screen_html.js";
/* Administrative deposit exceptions and seasonal letter review live only in Tools. */
// A confirmed decision by a named administrator, with its reason and source.
const overrideActorIncomplete = (b) =>
  b.version !== 1 ||
  !b.confirmed ||
  String(b.administrator || "").trim().length < 2 ||
  String(b.reason || "").trim().length < 20 ||
  !String(b.sourceReference || "").trim();

const overrideReceiptInvalid = (b) => !/^[0-9a-f]{32}$/.test(b.authorizationId || "") || !/^[0-9a-f]{64}$/.test(b.authorizationHash || "");

function overrideAuthorizationFault(b) {
  if (overrideActorIncomplete(b) || overrideReceiptInvalid(b)) return "Administrator override needs its named, confirmed helper authorization.";
  return "";
}

// The override was authorized for this case, citation, charge and pricing date.
const overrideIdentityChanged = (b, c, k) =>
  b.caseNumber !== k.number || b.citationNumber !== c.num || b.ordinance !== canonicalOrdinance(c.ord) || b.pricingDate !== (c.pricedOn || c.issued);

const overrideAmountChanged = (b, c) =>
  b.mode !== c.depositMode ||
  b.totalCents !== cents(c.amount) ||
  b.policyVersionHash !== c.policyVersionHash ||
  (b.mode === "base" && (b.baseCents !== cents(c.base) || b.courtCents !== cents(c.cc)));

function overrideCitationFault(b, c, k) {
  if (overrideIdentityChanged(b, c, k) || overrideAmountChanged(b, c))
    return "Administrator override no longer matches this citation; authorize it again.";
  return "";
}

function overrideHistoryFault(b, c) {
  if (
    b.approvedTier !== tierOrdinal(c.tier) ||
    b.approvedTier !== (c.computedTier || tierOrdinal(c.tier)) ||
    (b.scheduleEntryId || "") !== (c.scheduleEntryId || "") ||
    stableJSON(b.measurements || {}) !== stableJSON(c.measurements || {})
  )
    return "Administrator override pricing facts or citation history changed; authorize it again.";
  return "";
}

// A money deposit the schedule determines; mandatory appearances and unpriced charges cannot be overridden.
function scheduledDeposit(i, c) {
  if (!c || c.mandatoryAppearance) return false;
  const priced = resolveCitationAmount({
    ordinance: c.ord,
    libraryItem: itemLibraryKey(i),
    entryId: c.scheduleEntryId,
    tier: c.tier || 1,
    date: c.pricedOn || c.issued,
    measurements: c.measurements || {},
  });
  return priced.kind === "priced";
}

// Every editable draft citation with a scheduled money deposit, each draft re-priced first.
function overrideTargets(services) {
  const targets = [];
  for (const d of workspace.DOCS.filter((x) => x.draft && !x.pendingAmendment && !services.isLocked(x))) {
    refreshDraftPricing(services.citationPricing, d);
    for (const i of d.items || []) {
      const c = d.cits?.[i.id];
      if (scheduledDeposit(i, c)) targets.push({ d, i, c });
    }
  }
  return targets;
}

// A delayed authorization may only update the unchanged draft and citation it was requested for.
function overrideTargetCurrent(services, x, basis) {
  return (
    !!x &&
    workspace.DOCS.includes(x.d) &&
    x.d.draft &&
    !x.d.pendingAmendment &&
    !services.isLocked(x.d) &&
    x.d.cits?.[x.i.id] === x.c &&
    stableJSON({ caseNumber: docCase(x.d).number, citation: x.c }) === basis
  );
}

function actorFields() {
  return '<label class="f"><span>Named administrator</span><input name="administrator" required minlength="2"></label><label class="f"><span>Reason (at least 20 characters)</span><textarea name="reason" required minlength="20" rows="3"></textarea></label><label class="f"><span>Court / division source reference</span><input name="sourceReference" required></label><label><input type="checkbox" name="confirmed" required> I confirm this administrative decision and its source.</label>';
}

const LETTER_FIELDS = ["season", "reviewedOn", "webAddress", "westPhone", "eastPhone", "closing"];

function siteRows(sites) {
  return sites
    .map(
      ([a, b], n) =>
        '<div class="grid g2"><label class="f"><span>West Side · row ' +
        (n + 1) +
        '</span><textarea name="west-' +
        n +
        '" rows="2">' +
        dep_esc(a) +
        '</textarea></label><label class="f"><span>East Side · row ' +
        (n + 1) +
        '</span><textarea name="east-' +
        n +
        '" rows="2">' +
        dep_esc(b) +
        "</textarea></label></div>",
    )
    .join("");
}

function letterFormHTML(letter) {
  return html`<form id="admin-snow-letter-form"><p>Review the seasonal sand sites, contacts and web address. New citations use this review; issued copies keep their frozen content.</p><div class="grid g2"><label class="f"><span>Snow season</span><input name="season" value="${letter.season}" required placeholder="2026–27"></label><label class="f"><span>Reviewed on</span><input type="date" name="reviewedOn" value="${letter.reviewedOn || ""}" required></label></div><label class="f"><span>Snow-removal web address</span><input type="url" name="webAddress" value="${letter.webAddress}" required></label><div class="grid g2"><label class="f"><span>Streets West phone</span><input name="westPhone" value="${letter.westPhone}" required></label><label class="f"><span>Streets East phone</span><input name="eastPhone" value="${letter.eastPhone}" required></label></div><fieldset><legend>Sand sites · West Side / East Side</legend>${raw(siteRows(letter.sites))}</fieldset><label class="f"><span>Community assistance / closing line</span><textarea name="closing" rows="3" required>${letter.closing}</textarea></label>${raw(actorFields())}<p role="alert"></p><button class="btn btn-primary">Save reviewed seasonal content</button></form>`;
}

/* The reviewed letter: entered values, the confirmed status, and phone lines rewritten in every west-side row. */
function reviewedLetter(letter, v) {
  const updated = {
    ...letter,
    ...Object.fromEntries(LETTER_FIELDS.map((k) => [k, v[k]])),
    reviewStatus: "Confirmed by named administrator",
    sites: letter.sites.map((_, n) => [v["west-" + n], v["east-" + n]]),
  };
  updated.sites = updated.sites.map(([a, b]) => [
    a.replace(/Streets West: [\d-]+/, "Streets West: " + updated.westPhone).replace(/Streets East: [\d-]+/, "Streets East: " + updated.eastPhone),
    b,
  ]);
  return updated;
}

async function saveLetter(services, letter, e) {
  e.preventDefault();
  const form = e.target,
    dialog = form.closest("dialog"),
    v = Object.fromEntries(new FormData(form));
  try {
    const updated = reviewedLetter(letter, v);
    const result = await services.helperJSON("/administration/snow-letter", {
      administrator: v.administrator,
      reason: v.reason,
      sourceReference: v.sourceReference,
      confirmed: v.confirmed === "on",
      letter: updated,
    });
    services.snow.setLetter(result.letter);
    if (dialog?.isConnected && dialog.contains(form)) dialog.close();
    services.toast("Seasonal content updated for new snow citations.");
    services.render();
  } catch (error) {
    form.querySelector("[role=alert]").textContent = error.message;
  }
}

async function submitOverride(services, targets, e) {
  e.preventDefault();
  const form = e.target,
    v = Object.fromEntries(new FormData(form)),
    x = targets[Number(v.target)],
    dialog = form.closest("dialog"),
    basis = x && stableJSON({ caseNumber: docCase(x.d).number, citation: x.c });
  try {
    if (!overrideTargetCurrent(services, x, basis)) {
      services.toast("The draft changed. Reopen the administrator override and review the current citation.");
      return;
    }
    const result = await services.helperJSON("/administration/deposit-override", {
      caseNumber: docCase(x.d).number,
      citationNumber: x.c.num,
      ordinance: x.c.ord,
      pricingDate: x.c.pricedOn || x.c.issued,
      tier: x.c.computedTier || x.c.tier,
      scheduleEntryId: x.c.scheduleEntryId || "",
      measurements: x.c.measurements || {},
      mode: v.mode,
      amount: v.amount,
      administrator: v.administrator,
      reason: v.reason,
      sourceReference: v.sourceReference,
      confirmed: v.confirmed === "on",
    });
    if (!overrideTargetCurrent(services, x, basis)) {
      services.toast("The draft changed while authorization was pending. Reopen the administrator override and review the current citation.");
      return;
    }
    Object.assign(x.c, result);
    delete x.c.ok;
    if (v.mode === "total") delete x.c.assessments;
    delete x.c.reconfirmDeposit;
    x.c.pricedOn = x.c.overrideBasis.pricingDate;
    x.c.policyVersionHash = x.c.overrideBasis.policyVersionHash;
    workspace.DIRTY = true;
    await services.saveDrafts();
    if (dialog?.isConnected && dialog.contains(form)) dialog.close();
    services.toast("Administrator override recorded. Review the citation before issuance.");
    services.render();
  } catch (error) {
    form.querySelector("[role=alert]").textContent = error.message;
  }
}

export function initAdministration(services) {
  const esc = (value) => dep_esc(value);
  function overrideFault(c, d) {
    const b = c.overrideBasis,
      k = docCase(d);
    if (!b) return "";
    return overrideAuthorizationFault(b) || overrideCitationFault(b, c, k) || overrideHistoryFault(b, c);
  }
  async function openOverride() {
    if (!startup.HELPER?.ok || !workspace.CASEDIR?.helper) {
      services.toast("Connect the local helper and case folder first.");
      return;
    }
    const targets = overrideTargets(services);
    if (!targets.length) {
      services.toast("Open a draft with a determined money deposit before authorizing an exception.");
      return;
    }
    services.A11Y.utility(
      "Administrator deposit override",
      html`<form id="admin-deposit-form"><p>Authorize a single exceptional deposit from a court or division instruction. The citation retains the administrator, reason, source and authorization receipt.</p><label class="f"><span>Draft citation</span><select name="target">${raw(targets.map((x, n) => '<option value="' + n + '">' + esc(docCase(x.d).number + " · " + x.c.ord + " · " + x.c.num) + "</option>").join(""))}</select></label><label class="f"><span>Approved method</span><select name="mode"><option value="total">Approved total, including assessments</option><option value="base">Approved base plus scheduled assessments</option></select></label><label class="f"><span>Approved amount</span><input type="number" name="amount" min="0.01" step="0.01" required></label>${raw(actorFields())}<p role="alert"></p><button class="btn btn-primary">Record administrator override</button></form>`,
    );
    document.getElementById("admin-deposit-form").onsubmit = (e) => submitOverride(services, targets, e);
  }
  async function openLetter() {
    if (!startup.HELPER?.ok || !workspace.CASEDIR?.helper) {
      services.toast("Connect the local helper and case folder first.");
      return;
    }
    const context = services.navigation.utilityContext(),
      dialog = document.getElementById("utility-dialog"),
      content = dialog?.firstElementChild;
    const current = () =>
      services.navigation.utilityCurrent(context) && document.getElementById("utility-dialog") === dialog && dialog?.firstElementChild === content;
    try {
      const { letter } = await services.helperJSON("/administration/snow-letter");
      if (!current()) return;
      services.A11Y.utility("Administrator snow-letter review", letterFormHTML(letter));
      document.getElementById("admin-snow-letter-form").onsubmit = (e) => saveLetter(services, letter, e);
    } catch (error) {
      if (current()) services.toast(error.message);
    }
  }
  document.addEventListener("click", (e) => {
    if (e.target.closest?.("[data-admin-deposit]")) void openOverride();
    if (e.target.closest?.("[data-admin-snow-letter]")) void openLetter();
  });
  return { overrideFault, openOverride, openLetter };
}
