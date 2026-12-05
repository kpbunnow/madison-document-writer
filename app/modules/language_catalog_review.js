// Division catalog review: the review panel, its comparisons, drafts, selection and adoption.
import { esc } from "./presentation_format.js";
import { html, raw } from "./screen_html.js";
import { catalogState as catalog } from "./catalog_state.js";
import { workspaceState as workspace } from "./workspace_state.js";

/* Review panel sections, each a pure function of the entry, its latest review and the unsent form. */
export function reviewLine(r) {
  return r
    ? "<p>Reviewed " +
        `${esc(r.at)}` +
        " by " +
        `${esc(r.reviewer)}` +
        " · v" +
        `${r.version}` +
        " · source " +
        `${esc(r.source)}` +
        " · ordinance " +
        `${esc(r.ordinances.join(", "))}` +
        ". " +
        `${r.replaces ? "Preferred over " + esc(r.replaces) : ""}` +
        "</p>"
    : "";
}

export function reviewComparison(i, r, f) {
  return r
    ? html`<details><summary>Compare bundled, reviewed and draft wording</summary><p><strong>Bundled:</strong> ${i.a} · ${i.s.join("; ")}</p>\n      <p><strong>Current reviewed v${raw(r.version)}:</strong> ${r.wording} · ${r.ordinances.join("; ")}</p>\n      <p><strong>Unsubmitted form:</strong> ${f.wording} · ${f.ordinances}</p></details>`
    : "";
}

export function rebaseButton(key, form, f, r) {
  return form && f.baseVersion !== (r?.version || 0)
    ? '<button class="btn btn-sm" data-catalog-rebase="' +
        `${esc(key)}` +
        '">Use current v' +
        `${r?.version || 0}` +
        " as review basis (keep entered values)</button>"
    : "";
}

export function reviewFields(key, f) {
  return (
    '\n    <label>Reviewer <input data-catalog-field="reviewer" data-catalog-key="' +
    `${esc(key)}` +
    '" value="' +
    `${esc(f.reviewer)}` +
    '"></label>\n    <label>Approved corrective action <textarea data-catalog-field="wording" data-catalog-key="' +
    `${esc(key)}` +
    '">' +
    `${esc(f.wording)}` +
    '</textarea></label>\n    <label>Ordinance reference(s), separated by semicolons <input data-catalog-field="ordinances" data-catalog-key="' +
    `${esc(key)}` +
    '" value="' +
    `${esc(f.ordinances)}` +
    '"></label>\n    <label>Source / authority for review <input data-catalog-field="source" data-catalog-key="' +
    `${esc(key)}` +
    '" value="' +
    `${esc(f.source)}` +
    '"></label>\n    <label>Find an entry to replace <input type="search" data-catalog-replacement-query="' +
    `${esc(key)}` +
    '" value="' +
    `${esc(f.replacementQuery || "")}` +
    '" placeholder="Search title, ordinance or status"></label>\n    <label>Entry replaced (optional) <select data-catalog-field="replaces" data-catalog-key="' +
    `${esc(key)}` +
    '">'
  );
}

export function reviewFooter(key) {
  return (
    '</select></label>\n    <button class="btn btn-sm" data-catalog-save="' +
    `${esc(key)}` +
    '" data-catalog-status="approved">Record approved version</button>\n    <button class="btn btn-sm" data-catalog-save="' +
    `${esc(key)}` +
    '" data-catalog-status="retired">Retire entry</button>\n    <p class="hint">Review is an immutable, versioned shared record. It changes future selection only. Existing drafts need deliberate revision.</p>\n  </details>'
  );
}

/* app functions; direct dependencies use explicit shared state. */

export function languageCatalogCatalogReview(services, key) {
  return catalog.CATALOG_EVENTS.filter((e) => e.key === key).slice(-1)[0] || null;
}

export function languageCatalogCatalogReplacement(services, key) {
  return (
    catalog.CATALOG_EVENTS.filter(
      (e) => e.status === "approved" && e.replaces === key && languageCatalogCatalogReview(services, e.key)?.id === e.id,
    ).slice(-1)[0] || null
  );
}

export function languageCatalogCatalogStatus(services, i) {
  const key = services.catalogKey(i),
    review = languageCatalogCatalogReview(services, key),
    replacement = languageCatalogCatalogReplacement(services, key);
  if (review?.status === "retired") return { code: "retired", label: "Retired · historical only", review };
  if (replacement) return { code: "superseded", label: "Replaced by " + replacement.key, review, replacement };
  if (review?.status === "approved")
    return { code: "ready", label: "Reviewed v" + review.version + " · " + review.reviewer + " · " + review.at.slice(0, 10), review };
  if (!catalog.CATALOG_VERIFIED) return { code: "unknown", label: "Review status unavailable · selection paused" };
  if (!i.s.length) return { code: "incomplete", label: "Missing ordinance · division review required" };
  if (i.p === "draft") return { code: "review", label: "Draft · division review required" };
  return { code: "legacy", label: "Legacy selection · formal review not recorded" };
}

export function languageCatalogEffectiveCatalog(services, i) {
  const status = languageCatalogCatalogStatus(services, i),
    r = status.code === "ready" && status.review;
  return { ...i, a: r ? r.wording : i.a, s: r ? [...r.ordinances] : i.s, effectiveReview: r || null };
}

export function languageCatalogCatalogItem(services, key) {
  return services.allItems().find((i) => services.catalogKey(i) === key);
}

export function languageCatalogCatalogDraftBlocked(services, it) {
  const source = it.libraryKey && languageCatalogCatalogItem(services, it.libraryKey);
  const status = source && languageCatalogCatalogStatus(services, source);
  return (
    it.prov === "draft" ||
    (!!status && (["retired", "superseded"].includes(status.code) || (status.code === "ready" && it.catalogReviewId !== status.review.id)))
  );
}

export function languageCatalogCatalogDraftNotice(services, it) {
  const source = it.libraryKey && languageCatalogCatalogItem(services, it.libraryKey),
    status = source && languageCatalogCatalogStatus(services, source);
  if (!status || !["ready", "retired", "superseded"].includes(status.code)) return "";
  if (status.code === "ready" && it.catalogReviewId === status.review.id) return "";
  return (
    '<div class="hint no-print" role="status">' +
    "".concat(
      esc(
        status.code === "ready"
          ? "Catalog wording changed since selection. Your draft text is preserved."
          : status.code === "superseded"
            ? "Catalog entry is superseded. Review the preferred entry before issuing."
            : "Catalog entry was retired. Division review is required before issuing.",
      ),
    ) +
    "\n    " +
    "".concat(
      status.code === "ready"
        ? '<button class="btn btn-sm" data-adopt-catalog="' + `${esc(it.id)}` + '">Review and use v' + `${status.review.version}` + "</button>"
        : "",
    ) +
    "</div>"
  );
}

export function languageCatalogAdoptCatalogReview(services, d, it) {
  const source = it.libraryKey && languageCatalogCatalogItem(services, it.libraryKey),
    status = source && languageCatalogCatalogStatus(services, source);
  if (!d?.draft || !it || !status || status.code !== "ready") return false;
  if (
    !confirm(
      "Compare current draft:\n" +
        it.text +
        "\nOrdinance: " +
        (it.sections || []).join("; ") +
        "\n\nReviewed v" +
        status.review.version +
        ":\n" +
        status.review.wording +
        "\nOrdinance: " +
        status.review.ordinances.join("; ") +
        "\n\nReplace the draft wording and ordinance? Item identity stays the same.",
    )
  )
    return false;
  it.text = status.review.wording;
  it.sections = [...status.review.ordinances];
  it.prov = "approved";
  it.catalogVersion = status.review.version;
  it.catalogReviewId = status.review.id;
  workspace.DIRTY = true;
  services.saveDrafts();
  services.refreshSheet();
  return true;
}

export function languageCatalogCatalogSelection(services, i) {
  const status = languageCatalogCatalogStatus(services, i),
    r = status.review;
  return status.code === "ready"
    ? { ...i, a: r.wording, s: r.ordinances, p: "approved", catalogVersion: r.version, catalogReviewId: r.id }
    : { ...i, catalogVersion: 0 };
}

export function languageCatalogCatalogVisible(services, i, filter) {
  const s = languageCatalogCatalogStatus(services, i).code;
  return (
    !filter ||
    filter === "all" ||
    (filter === "approved" && s === "ready") ||
    (filter === "usable" && ["ready", "legacy"].includes(s)) ||
    (filter === "review" && ["review", "incomplete"].includes(s)) ||
    (filter === "legacy" && ["legacy", "superseded", "retired"].includes(s))
  );
}

export function languageCatalogCatalogForm(services, key, i, r) {
  return (
    (catalog.CATALOG_FORMS[key] && typeof catalog.CATALOG_FORMS[key] === "object" && !Array.isArray(catalog.CATALOG_FORMS[key])
      ? catalog.CATALOG_FORMS[key]
      : null) || {
      reviewer: "",
      wording: r?.wording || i.a,
      ordinances: (r?.ordinances || i.s).join("; "),
      source: r?.source || "",
      replaces: r?.replaces || "",
      baseVersion: r?.version || 0,
    }
  );
}

export function languageCatalogCatalogReplacementOptions(services, key, selected, query = "") {
  return (
    '<option value="">None</option>' +
    services
      .allItems()
      .filter((x) => services.catalogKey(x) !== key)
      .map((x) => {
        const k = services.catalogKey(x),
          s = languageCatalogCatalogStatus(services, x),
          e = languageCatalogEffectiveCatalog(services, x);
        return { k, label: x.t + " · " + e.s.join(", ") + " · " + s.label };
      })
      .filter((x) => !query || x.k === selected || x.label.toLowerCase().includes(query.toLowerCase()))
      .map((x) => `<option value="${esc(x.k)}" ${selected === x.k ? "selected" : ""}>${esc(x.label)}</option>`)
      .join("")
  );
}

export function languageCatalogCatalogReviewPanel(services, i) {
  const key = services.catalogKey(i),
    s = languageCatalogCatalogStatus(services, i),
    r = s.review;
  const f = languageCatalogCatalogForm(services, key, i, r);
  const form = catalog.CATALOG_FORMS[key];
  return (
    '<details class="lib-guidance" ' +
    `${form?.open ? "open" : ""}` +
    "><summary>Division review administration · " +
    `${esc(s.label)}` +
    "</summary>\n    <p>Source: " +
    `${esc(i.p || "export")}` +
    "" +
    `${i.legacyKeys?.length ? " · overlaps " + esc(i.legacyKeys.join(", ")) : ""}` +
    ".</p>\n    " +
    reviewLine(r) +
    "\n    " +
    reviewComparison(i, r, f) +
    "\n    " +
    "".concat(form?.error ? `<p class="save-error" role="alert">${esc(form.error)}</p>` : "") +
    "\n    " +
    rebaseButton(key, form, f, r) +
    reviewFields(key, f) +
    "".concat(
      form?.open
        ? languageCatalogCatalogReplacementOptions(services, key, f.replaces, f.replacementQuery)
        : '<option value="' + esc(f.replaces) + '">Open to browse entries</option>',
    ) +
    reviewFooter(key)
  );
}
