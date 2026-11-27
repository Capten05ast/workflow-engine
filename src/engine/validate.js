


const { getExecutor } = require("../nodes");

function validateWorkflow(body) {
  const errors = [];
  const nodes = Array.isArray(body.nodes) ? body.nodes : [];
  const edges = Array.isArray(body.edges) ? body.edges : [];

  if (!body.name || !String(body.name).trim()) errors.push("name is required");
  if (nodes.length === 0) errors.push("at least one node is required");

  const ids = new Set();
  for (const n of nodes) {
    if (!n.id) {
      errors.push("every node needs an id");
      continue;
    }
    if (ids.has(n.id)) errors.push(`duplicate node id ${n.id}`);
    ids.add(n.id);
    try {
      getExecutor(n.type);
    } catch {
      errors.push(`node ${n.id} has unknown type "${n.type}"`);
    }
  }

  for (const e of edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) {
      errors.push(`edge ${e.from} -> ${e.to} points to a missing node`);
    }
  }

  return errors;
}

module.exports = { validateWorkflow };


