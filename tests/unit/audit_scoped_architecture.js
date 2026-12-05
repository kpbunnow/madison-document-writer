/* Retain bounded ownership after the state and service-interface migrations. */
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  acorn = require("acorn");
const { serviceInterfaces, sourceInterfaces, compositionCensus } = require("../../tools/service_interfaces.cjs");
const { moduleGraph } = require("../../tools/module_graph.cjs");
const directory = path.resolve(__dirname, "../../app/modules");
const boundaries = ["workspace", "editor", "startup", "catalog", "recovery", "imports"].map((name) => name + "_state.js");
// Area modules read and write shared fields only through the owning boundaries; app_core.js remains the root.
// reports_screens and reports_services were split (tests/fixtures/split_owners.cjs); their siblings hold the former
// module-level code that reads the root store, and reports_screens itself no longer does.
const reportSiblings = [
  "reports_screens_case.js",
  "reports_screens_export.js",
  "reports_screens_frame.js",
  "reports_screens_map.js",
  "reports_screens_table.js",
  "reports_screens_views.js",
  "reports_screens_workbook.js",
  "reports_services_filters.js",
  "reports_services_rows.js",
  "reports_services_status.js",
  "reports_services_values.js",
  "reports_services_views.js",
  "reports_services_writer.js",
];
const allowed = new Set(["app_core.js", "reports_core.js", "reports_services.js", "reports_view_contexts.js", ...reportSiblings, ...boundaries]);
const graph = moduleGraph(directory),
  importers = Object.keys(graph.imports).filter((name) => graph.imports[name].includes("./state.js"));
assert.deepEqual(new Set(importers), allowed, "new root-state coupling requires architectural review");
assert.deepEqual(graph.cycles, []);
// The root only initializes the store: every other read or write goes through the owning boundary.
{
  const core = acorn.parse(fs.readFileSync(path.join(directory, "app_core.js"), "utf8"), { ecmaVersion: 2022, sourceType: "module" });
  const initializers = new Set();
  for (const node of core.body) {
    const e = node.type === "ExpressionStatement" ? node.expression : null;
    if (e?.type === "AssignmentExpression" && e.left.type === "MemberExpression" && e.left.object.name === "WriterState")
      initializers.add(e.left.object);
    if (e?.callee?.object?.name === "Object" && e.callee.property.name === "assign" && e.arguments[1]?.callee?.name === "catalogDeviceState")
      initializers.add(e.arguments[0]);
  }
  const stray = [];
  (function visit(node) {
    if (!node || typeof node.type !== "string") return;
    if (node.type === "Identifier" && node.name === "WriterState" && !initializers.has(node)) stray.push(node.start);
    if (node.type === "ImportDeclaration") return;
    for (const value of Object.values(node))
      for (const child of Array.isArray(value) ? value : [value]) if (child && typeof child === "object") visit(child);
  })(core);
  assert.deepEqual(stray, [], "app_core.js reads or writes shared fields only at top-level initialization");
}
const fields = new Set();
for (const name of boundaries) {
  const syntax = acorn.parse(fs.readFileSync(path.join(directory, name), "utf8"), { ecmaVersion: 2022, sourceType: "module" });
  const declaration = syntax.body.find((node) => node.type === "ExportNamedDeclaration").declaration.declarations[0];
  assert.equal(declaration.init.callee.object.name, "Object");
  assert.equal(declaration.init.callee.property.name, "freeze");
  const properties = declaration.init.arguments[0].properties;
  const reads = properties.filter((property) => property.kind === "get"),
    writes = properties.filter((property) => property.kind === "set");
  assert.equal(properties.length, reads.length + writes.length);
  assert.ok(reads.length <= 25);
  assert.deepEqual(new Set(reads.map((property) => property.key.name)), new Set(writes.map((property) => property.key.name)));
  for (const property of reads) {
    assert.equal(fields.has(property.key.name), false, "state fields have one boundary owner");
    fields.add(property.key.name);
    const statement = property.value.body.body;
    assert.equal(statement.length, 1);
    assert.equal(statement[0].argument.object.name, "WriterState");
    assert.equal(statement[0].argument.property.name, property.key.name);
  }
}
assert.equal(fields.size, 70, "review any change to the existing root-state surface");
// Writer composition is app_core.js plus the service-area modules it composes.
const compositionFiles = ["app_core.js", ...fs.readdirSync(directory).filter((name) => /^[a-z_]+_area\.js$/.test(name))];
const census = compositionFiles
  .map((name) => compositionCensus(fs.readFileSync(path.join(directory, name), "utf8")))
  .reduce((total, counts) => Object.fromEntries(Object.entries(total).map(([key, value]) => [key, value + counts[key]])));
assert.ok(census.forwarders <= 19, "new transparent forwarding boilerplate must use declared composition");
assert.ok(census.getters <= 8, "retain only the reviewed custom getter compositions");
assert.deepEqual(
  compositionCensus("const old={get current(){return current;},call:(...args)=>call(...args)};createOwner(deferredServices({a:()=>a}));"),
  { getters: 1, forwarders: 1, declarations: 1, resolvers: 1 },
);
assert.equal(compositionCensus("const native=(...args)=>window.scrollTo(...args);const custom=(...args)=>call(...args, true);").forwarders, 0);
const interfaces = serviceInterfaces(directory);
assert.ok(interfaces.length > 100, "inventory must include Writer and Reports composition");
for (const row of interfaces) {
  assert.ok(row.fields <= 25, row.scope + ": " + row.fields);
  assert.deepEqual(row.opaque, [], row.scope + ": only statically declared fields");
}
assert.deepEqual(
  sourceInterfaces('createOwner(deferredServices({first:()=>first,current:()=>current},["current"]))', "fixture").map(({ fields }) => fields),
  [2],
);
const sample = sourceInterfaces("createOwner({ui:{first:()=>first},get current(){return current;}})", "fixture");
assert.deepEqual(
  sample.map(({ fields }) => fields),
  [2, 1],
);
assert.deepEqual(sourceInterfaces("initOwner({...wide})", "fixture")[0].opaque, ["SpreadElement"]);
assert.deepEqual(sourceInterfaces("initOwner({[key]:value})", "fixture")[0].opaque, ["Property"]);
console.log(
  JSON.stringify({
    passed: true,
    composition: census,
    stateImporters: importers.length,
    ownedStateFields: fields.size,
    interfaces: interfaces.length,
    largestInterface: Math.max(...interfaces.map((row) => row.fields)),
    cycles: graph.cycles.length,
  }),
);
