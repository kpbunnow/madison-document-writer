/* Canonicalize the approved lazy declaration into the literal descriptor shape it generates.
   Only zero-argument identifier resolvers and explicit value-name lists are accepted.
   Inside a service-area module, a value owned by another area is read from its injected group
   (`features.snow`); that same-named member is canonicalized to the identifier it stands for. */
const assert = require("node:assert/strict");
function areaValue(node, key) {
  if (node?.type !== "MemberExpression" || node.computed || node.object.type !== "Identifier" || node.property.name !== key) return node;
  return { type: "Identifier", name: key, start: node.start, end: node.end };
}
function literalComposition(node) {
  const properties = node.properties.map((property) => {
    if (property.type !== "Property" || property.kind !== "get" || property.value.body.body.length !== 1) return property;
    const [statement] = property.value.body.body;
    if (statement.type !== "ReturnStatement") return property;
    const argument = areaValue(statement.argument, property.key.name);
    if (argument === statement.argument) return property;
    const body = { ...property.value.body, body: [{ ...statement, argument }] };
    return { ...property, value: { ...property.value, body } };
  });
  return { ...node, properties };
}
function serviceComposition(node) {
  if (node.type === "ObjectExpression") return literalComposition(node);
  assert.equal(node.type, "CallExpression");
  assert.equal(node.callee.name, "deferredServices", "only the independently tested lazy adapter is allowed");
  assert.ok(node.arguments.length >= 1 && node.arguments.length <= 2);
  const [bindings, values] = node.arguments;
  assert.equal(bindings.type, "ObjectExpression");
  if (values) assert.equal(values.type, "ArrayExpression");
  const valueKeys = (values?.elements || []).map((element) => {
    assert.equal(element.type, "Literal");
    assert.equal(typeof element.value, "string");
    return element.value;
  });
  assert.equal(new Set(valueKeys).size, valueKeys.length);
  const keys = new Set();
  const properties = bindings.properties.map((property) => {
    assert.equal(property.type, "Property", "no spread registry");
    assert.equal(property.kind, "init");
    assert.equal(property.computed, false);
    assert.equal(typeof property.key.name, "string");
    assert.notEqual(property.key.name, "__proto__", "resolver declarations must use own data properties");
    assert.equal(keys.has(property.key.name), false);
    keys.add(property.key.name);
    assert.equal(property.value.type, "ArrowFunctionExpression");
    assert.equal(property.value.async, false);
    assert.equal(property.value.params.length, 0);
    const target = areaValue(property.value.body, property.key.name);
    assert.equal(target.type, "Identifier", "resolver must defer a named binding");
    const getter = valueKeys.includes(property.key.name);
    return {
      ...property,
      kind: getter ? "get" : "init",
      value: getter
        ? { type: "FunctionExpression", body: { type: "BlockStatement", body: [{ type: "ReturnStatement", argument: target }] } }
        : { type: "ArrowFunctionExpression", body: { type: "CallExpression", callee: target } },
    };
  });
  for (const key of valueKeys) assert.ok(keys.has(key), "value must name a declared binding");
  return { type: "ObjectExpression", properties };
}
module.exports = { serviceComposition };
