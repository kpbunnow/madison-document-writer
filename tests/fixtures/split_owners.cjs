/* Owners whose module-level functions were split into sibling modules, and the inverse for frozen-original
   comparisons: `unsplit` rebuilds the owner's former single-module source (the siblings' declarations inlined, their
   imports merged), so a retained original spliced into it is reached by every caller, as before the split. */
const fs = require("fs");
const path = require("path");
const acorn = require("acorn");
const MODULES = path.resolve(__dirname, "../../app/modules");
const SPLITS = {
  new_documents: ["new_document_eligibility", "new_document_readiness", "new_document_edits", "new_document_scoped", "new_document_actions"],
  accela_import: ["accela_import_comparison", "accela_import_accept", "accela_import_plan", "accela_import_panels", "accela_import_lookup"],
  case_projection: ["case_projection_violations", "case_projection_replay", "case_projection_dates", "case_projection_rows"],
  case_recovery: ["case_recovery_checks", "case_recovery_restore", "case_recovery_import"],
  language_catalog: ["language_catalog_compare", "language_catalog_status", "language_catalog_review", "language_catalog_shared_change"],
  citation_workflow: ["citation_workflow_deposits", "citation_workflow_edits", "citation_workflow_checks", "citation_workflow_cards"],
  document_readiness: ["document_readiness_rules", "document_readiness_targets"],
  document_render: [
    "document_render_mailing",
    "document_render_due",
    "document_render_rows",
    "document_render_notice_parts",
    "document_render_history",
    "document_render_citation",
  ],
  editor_events: ["editor_events_input", "editor_events_register", "editor_events_actions"],
  reports_screens: [
    "reports_screens_frame",
    "reports_screens_export",
    "reports_screens_case",
    "reports_screens_table",
    "reports_screens_map",
    "reports_screens_views",
    "reports_screens_workbook",
  ],
  reports_services: [
    "reports_services_status",
    "reports_services_rows",
    "reports_services_filters",
    "reports_services_views",
    "reports_services_values",
    "reports_services_writer",
  ],
  reinspection: ["reinspection_followup", "reinspection_worksheet_html", "reinspection_walk", "reinspection_check_targets"],
};
const parse = (source) => acorn.parse(source, { ecmaVersion: 2022, sourceType: "module" });
const siblingFiles = new Set(Object.values(SPLITS).flatMap((list) => list.map((name) => "./" + name + ".js")));

function unsplit(source) {
  const ast = parse(source);
  const owner = Object.keys(SPLITS).find((name) =>
    ast.body.some((n) => n.type === "ImportDeclaration" && SPLITS[name].some((s) => n.source.value === "./" + s + ".js")),
  );
  if (!owner) return source;
  const imports = new Map(); // local -> {source, imported}
  const bodies = [];
  // Names the owner re-exports from a sibling were the owner's own exports before the split.
  const reexported = new Set(
    ast.body
      .filter((n) => n.type === "ExportNamedDeclaration" && n.source && siblingFiles.has(n.source.value))
      .flatMap((n) => n.specifiers.map((x) => x.exported.name)),
  );
  const declared = (n) => {
    const d = n.declaration;
    return d.id ? [d.id.name] : d.declarations.map((v) => v.id.name);
  };
  const take = (tree, text, keepBody) => {
    for (const n of tree.body) {
      if (n.type === "ImportDeclaration") {
        if (siblingFiles.has(n.source.value)) continue;
        for (const s of n.specifiers) {
          const imported = s.type === "ImportSpecifier" ? s.imported.name : s.type === "ImportDefaultSpecifier" ? "default" : "*";
          const prior = imports.get(s.local.name);
          if (prior && (prior.source !== n.source.value || prior.imported !== imported)) throw new Error("conflicting binding " + s.local.name);
          imports.set(s.local.name, { source: n.source.value, imported });
        }
      } else if (keepBody)
        bodies.push(
          n.type === "ExportNamedDeclaration" && n.declaration && !declared(n).some((name) => reexported.has(name))
            ? text.slice(n.declaration.start, n.end)
            : text.slice(n.start, n.end),
        );
    }
  };
  for (const name of SPLITS[owner]) {
    const text = fs.readFileSync(path.join(MODULES, name + ".js"), "utf8");
    take(parse(text), text, true);
  }
  take(ast, source, false);
  const header = [...imports]
    .map(([local, { source: from, imported }]) =>
      imported === "*"
        ? `import * as ${local} from "${from}";`
        : imported === "default"
          ? `import ${local} from "${from}";`
          : `import { ${imported} as ${local} } from "${from}";`,
    )
    .join("\n");
  const ownerBody = ast.body
    .filter((n) => n.type !== "ImportDeclaration" && !(n.type === "ExportNamedDeclaration" && n.source && siblingFiles.has(n.source.value)))
    .map((n) => source.slice(n.start, n.end));
  return header + "\n" + bodies.join("\n") + "\n" + ownerBody.join("\n") + "\n";
}
/* For a retained original spliced into a split owner's source: imports every name the source reads but no longer binds
   at module level, from the sibling module that now exports it or from the module a sibling imports it from (the
   owner's former imports moved with its functions). The owner's own code is unchanged; only its former scope returns. */
function withFormerScope(source) {
  const ast = parse(source);
  const owner = Object.keys(SPLITS).find((name) =>
    ast.body.some((n) => n.type === "ImportDeclaration" && SPLITS[name].some((s) => n.source.value === "./" + s + ".js")),
  );
  if (!owner) return source;
  const bound = new Set();
  for (const n of ast.body) {
    if (n.type === "ImportDeclaration") n.specifiers.forEach((s) => bound.add(s.local.name));
    const d = n.type === "ExportNamedDeclaration" ? n.declaration : n;
    if (d?.type === "FunctionDeclaration") bound.add(d.id.name);
    if (d?.type === "VariableDeclaration") d.declarations.forEach((v) => v.id.name && bound.add(v.id.name));
  }
  const providers = new Map();
  for (const name of SPLITS[owner]) {
    const file = "./" + name + ".js",
      sibling = parse(fs.readFileSync(path.join(MODULES, name + ".js"), "utf8"));
    for (const n of sibling.body) {
      const d = n.type === "ExportNamedDeclaration" ? n.declaration : null;
      if (d?.type === "FunctionDeclaration") providers.set(d.id.name, `import { ${d.id.name} } from "${file}";`);
      if (d?.type === "VariableDeclaration") d.declarations.forEach((v) => providers.set(v.id.name, `import { ${v.id.name} } from "${file}";`));
    }
  }
  for (const name of SPLITS[owner]) {
    const sibling = parse(fs.readFileSync(path.join(MODULES, name + ".js"), "utf8"));
    for (const n of sibling.body)
      if (n.type === "ImportDeclaration" && !siblingFiles.has(n.source.value))
        for (const s of n.specifiers)
          if (s.type === "ImportSpecifier" && !providers.has(s.local.name))
            providers.set(s.local.name, `import { ${s.imported.name} as ${s.local.name} } from "${n.source.value}";`);
  }
  const used = new Set();
  for (const token of acorn.tokenizer(source, { ecmaVersion: 2022, sourceType: "module" })) if (token.type.label === "name") used.add(token.value);
  const lines = [...used].filter((name) => !bound.has(name) && providers.has(name)).map((name) => providers.get(name));
  return lines.join("\n") + (lines.length ? "\n" : "") + source;
}
module.exports = { SPLITS, unsplit, withFormerScope };
