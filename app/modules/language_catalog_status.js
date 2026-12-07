// Saved work, connection health and lock status panels, and workflow preferences.
import { savedCaseState, savedWorkHTML } from "./saved_work.js";
import { editorState as editor } from "./editor_state.js";
import { html, raw } from "./screen_html.js";
import { esc } from "./presentation_format.js";
import { BUILD } from "./data/build_identity.js";
import { workspaceState as workspace } from "./workspace_state.js";
import { supportDiagnostics } from "./support_diagnostics.js";

/* Named lazy adapters preserve review/preflight authority and live workspace references. */
export function savedWorkFocusTarget(dialog, summary, id, data) {
  return summary
    ? dialog.querySelector('[data-saved-detail="' + summary + '"] > summary')
    : id
      ? document.getElementById(id)
      : data?.safetyCase
        ? [...dialog.querySelectorAll("[data-safety-case]")].find((el) => el.dataset.safetyCase === data.safetyCase)
        : data
          ? [...dialog.querySelectorAll("button")].find((el) => Object.entries(data).every(([key, value]) => el.dataset[key] === value))
          : null;
}

export function languageCatalogSafetyCaseStatus(services, k) {
  const result = savedCaseState(services.app_savedworkContext(), k);
  return [result.status, result.label, result.action];
}

/* The focused control's identity, read before the panel is replaced. */
export function savedWorkFocus() {
  const active = document.activeElement,
    button = active?.closest("button"),
    data = button ? { ...button.dataset } : null,
    id = active?.id,
    summary = active?.matches("summary") ? active.parentElement.dataset.savedDetail : "";
  return { active, data, id, summary };
}

// Keep focus and disclosures during the late health response.
export function replaceSavedWorkPanel(services, cid, health) {
  const dialog = document.getElementById("utility-dialog"),
    panel = dialog.querySelector("[data-saved-work-panel]");
  const open = [...panel.querySelectorAll("details[open][data-saved-detail]")].map((el) => el.dataset.savedDetail);
  const { active, data, id, summary } = savedWorkFocus();
  panel.outerHTML = savedWorkHTML(services.app_savedworkContext(), cid, health);
  for (const key of open) dialog.querySelector('[data-saved-detail="' + key + '"]')?.setAttribute("open", "");
  const target = savedWorkFocusTarget(dialog, summary, id, data);
  if (active && !active.isConnected) (target || dialog.querySelector("[data-utility-close]"))?.focus({ preventScroll: true });
}

export async function languageCatalogShowSafety(services, cid = "") {
  const context = services.navigation.utilityContext();
  let health;
  // The panel opens immediately; slow connection checks must not hide device recovery.
  services.captureWork();
  if (editor.state.modal) {
    editor.state.modal = null;
    services.render();
  }
  services.A11Y.utility("Saved work & connection", savedWorkHTML(services.app_savedworkContext(), cid, { checking: true }));
  try {
    health = await services.helperJSON("/dw-status");
  } catch (error) {
    health = { error: error.message };
  }
  if (!services.navigation.utilityCurrent(context) || !document.querySelector("[data-saved-work-panel]")) return false;
  editor.SAFETY_HEALTH = health;
  replaceSavedWorkPanel(services, cid, health);
}

export async function languageCatalogShowHealth(services, probe = false) {
  const context = services.navigation.utilityContext();
  let health;
  try {
    health = await services.helperJSON(probe ? "/setup/probe" : "/dw-status", probe ? {} : undefined);
  } catch (error) {
    health = { error: error.message };
  }
  if (!services.navigation.utilityCurrent(context)) return false;
  editor.SAFETY_HEALTH = health;
  const h = editor.SAFETY_HEALTH,
    check = (x) => (x === true ? "Available" : x === false ? "Unavailable" : "Not tested");
  const fields = [
    ["External integrity anchor", h.integrityAnchor || "Not configured"],
    ["Local address parser", h.addressParserStatus || "address parser unavailable; R19 fallback"],
    ["Shared folder reachable", check(h.shareReachable)],
    ["Share and case folder writable", check(h.shareWritable)],
    ["Chrome / Edge PDF renderer", check(h.chrome)],
    ["Outlook draft handoff", check(h.outlook)],
    ["Case lookup configuration", check(h.lookupConfigured)],
    ["Case lookup Windows support", check(h.lookupPlatform)],
    ["Report server connection", h.lookupConnection || "Not tested"],
    ["Catalog manifest", check(h.catalogManifest)],
    ["Program/helper versions", h.versionMatch && h.version === services.navigation.helperVersion() ? "Match" : "Mismatch or helper unavailable"],
    ["Checked at", h.checkedAt || "Unavailable"],
  ];
  services.A11Y.utility(
    "Connection & setup",
    html`<table><caption>Connection and installation checks</caption><thead><tr><th scope="col">Check</th><th scope="col">Result</th></tr></thead><tbody>${raw("".concat(fields.map(([label, value]) => `<tr><th scope="row">${label}</th><td>${esc(value)}</td></tr>`).join("")))}</tbody></table><p>${raw("".concat(esc(h.error || "The report server connection is tested by an explicit case lookup. No case content is included in these diagnostics.")))}</p><button class="btn" data-health-probe>Test share write access</button> <button class="btn" data-diagnostics-copy>Copy diagnostics</button><label>IT diagnostics <textarea id="it-diagnostics" readonly rows="8">${raw("".concat(esc(JSON.stringify(supportDiagnostics({ build: BUILD, helper: h, checks: fields, userAgent: navigator.userAgent, pending: workspace.PENDING || [], docs: workspace.DOCS || [], lastWrite: workspace.LASTWRITE }), null, 2))))}</textarea></label>`,
  );
}

export async function languageCatalogInspectLock(services) {
  const context = services.navigation.utilityContext(),
    dialog = document.getElementById("utility-dialog"),
    contents = dialog?.firstChild,
    current = () =>
      services.navigation.utilityCurrent(context) &&
      document.getElementById("utility-dialog") === dialog &&
      (!dialog || (dialog.open && dialog.firstChild === contents));
  const number = prompt("Case number whose lock should be inspected");
  if (!number) return;
  try {
    const lock = await services.helperJSON("/locks/status?number=" + encodeURIComponent(number));
    if (!current()) return;
    editor.SAFETY_LOCK = { number, ...lock };
    languageCatalogShowLock(services);
  } catch (error) {
    if (current()) services.toast(error.message, { severity: "error" });
  }
}

export function languageCatalogShowLock(services) {
  const lock = editor.SAFETY_LOCK;
  if (!lock) return;
  services.A11Y.utility(
    "Shared lock assistant",
    lock.present
      ? html`<p><strong>${lock.scope || "Case saving"}</strong> is locked. Ask an administrator to check the owning helper.</p><p>Computer: <strong>${lock.host}</strong>. Process: ${raw(lock.pid)}. Created: ${new Date(lock.at * 1000).toLocaleString()}. Age: ${raw(Math.floor(lock.ageSeconds / 60))} minutes.</p><p>Ask the administrator to verify that the owning helper has stopped and no save is running. Age alone does not establish that a lock is stale. Folder permissions govern administration; this form records the administrator's confirmation.</p><form id="lock-release-form"><label>Administrator name <input name="administrator" required minlength="2" maxlength="120"></label><label>Verification and reason <textarea name="reason" required minlength="15" maxlength="1000"></textarea></label><label><input name="confirmed" type="checkbox" required> Administrator has confirmed it is safe to release this lock</label><button class="btn" type="submit">Release verified lock with audit note</button></form>`
      : "<p>No lock is present for this case.</p>",
  );
}

export function languageCatalogSaveWorkflowPrefs(services) {
  try {
    localStorage.setItem(services.WORKFLOW_PREFS_KEY, JSON.stringify(workspace.WORKFLOW_PREFS));
  } catch {
    services.toast("Could not save workspace preferences", { severity: "error" });
  }
}
