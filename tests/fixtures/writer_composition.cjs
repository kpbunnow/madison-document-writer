/* Writer service declarations in construction order: app_core.js, with each service-area factory
   call expanded in place into the declarations of its area module. Read-only syntax inspection. */
const fs = require("node:fs"),
  path = require("node:path"),
  acorn = require("acorn");
const directory = path.resolve(__dirname, "../../app/modules");
const parse = (file) => acorn.parse(fs.readFileSync(path.join(directory, file), "utf8"), { ecmaVersion: 2022, sourceType: "module" });
const AREA_MODULE = /^\.\/[a-z_]+_area\.js$/;

function areaDeclarations(file, factory) {
  const fn = parse(file)
    .body.map((node) => node.declaration || node)
    .find((node) => node.type === "FunctionDeclaration" && node.id.name === factory);
  if (!fn) throw new Error(file + " does not declare " + factory);
  const parameter = fn.params[0]?.name;
  // `const { … } = core.group` and `const group = core.group` receive injected dependencies; they construct nothing.
  const injected = (d) => d.init?.type === "MemberExpression" && d.init.object.type === "Identifier" && d.init.object.name === parameter;
  return fn.body.body.flatMap((statement) => statement.declarations || []).filter((d) => !injected(d));
}

function writerDeclarations() {
  const core = parse("app_core.js"),
    areas = {};
  for (const node of core.body)
    if (node.type === "ImportDeclaration" && AREA_MODULE.test(node.source.value))
      node.specifiers.forEach((s) => (areas[s.local.name] = node.source.value.slice(2)));
  return core.body.flatMap((node) =>
    ((node.declaration || node).declarations || []).flatMap((d) => {
      const factory = d.init?.type === "CallExpression" && d.init.callee.name;
      return factory && areas[factory] ? areaDeclarations(areas[factory], factory) : [d];
    }),
  );
}

module.exports = { writerDeclarations, AREA_MODULE };
