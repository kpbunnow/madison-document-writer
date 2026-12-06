/* Syntax-based third-party import inventory. No modules under inspection are evaluated. */
const fs = require("node:fs"),
  path = require("node:path"),
  acorn = require("acorn");
function literal(node) {
  if (node?.type === "Literal" && typeof node.value === "string") return node.value;
  if (node?.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis[0].value.cooked;
  return null;
}
function inventory(root) {
  const packages = new Set(),
    unresolved = [];
  for (const folder of ["app/modules", "app/assets"]) {
    const base = path.join(root, folder);
    for (const name of fs
      .readdirSync(base)
      .filter((name) => name.endsWith(".js"))
      .sort()) {
      const file = folder + "/" + name;
      const tree = acorn.parse(fs.readFileSync(path.join(base, name), "utf8"), { ecmaVersion: "latest", sourceType: "module" });
      function add(source, kind) {
        const value = literal(source);
        if (value === null) unresolved.push(file + ": " + kind);
        else if (!value.startsWith("./") && !value.startsWith("../")) packages.add(value);
      }
      function visit(node) {
        if (!node || typeof node !== "object") return;
        if (Array.isArray(node)) return node.forEach(visit);
        if (["ImportDeclaration", "ExportNamedDeclaration", "ExportAllDeclaration"].includes(node.type) && node.source)
          add(node.source, "static import");
        else if (node.type === "ImportExpression") add(node.source, "dynamic import");
        else if (node.type === "CallExpression" && node.callee.type === "Identifier" && node.callee.name === "require")
          add(node.arguments[0], "require");
        Object.values(node).forEach(visit);
      }
      visit(tree);
    }
  }
  return { packages: [...packages].sort(), unresolved: [...new Set(unresolved)].sort() };
}
module.exports = { inventory };
if (require.main === module) process.stdout.write(JSON.stringify(inventory(path.resolve(process.argv[2]))));
