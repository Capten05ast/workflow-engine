


function getPath(obj, path) {
  return path
    .split(".")
    .reduce((acc, key) => (acc == null ? undefined : acc[key]), obj);
}

function resolveString(str, view) {
  // whole string is one placeholder: keep the original type (number, object...)
  const whole = str.match(/^\{\{\s*([^}]+?)\s*\}\}$/);
  if (whole) return getPath(view, whole[1]);

  // placeholders inside a longer string: turn the value into text
  return str.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, path) => {
    const v = getPath(view, path);
    if (v === undefined || v === null) return "";
    return typeof v === "object" ? JSON.stringify(v) : String(v);
  });
}

function resolveTemplates(value, context) {
  // lets templates use {{trigger.x}} and {{n1.output.y}}
  const view = { trigger: context.trigger, ...context.nodes };

  const walk = (val) => {
    if (typeof val === "string") return resolveString(val, view);
    if (Array.isArray(val)) return val.map(walk);
    if (val && typeof val === "object") {
      return Object.fromEntries(Object.entries(val).map(([k, v]) => [k, walk(v)]));
    }
    return val;
  };

  return walk(value);
}

module.exports = { resolveTemplates };





