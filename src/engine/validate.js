


const { checkCronConfig } = require("../triggers/cronCheck");
const { getExecutor } = require("../nodes");

function checkStructure(nodes, edges) {
  const errors = [];

  // count incoming arrows for every node
  const incoming = new Map(nodes.map((n) => [n.id, 0]));
  for (const e of edges) incoming.set(e.to, incoming.get(e.to) + 1);

  // a start node is a node nobody points to
  const starts = nodes.filter((n) => incoming.get(n.id) === 0);
  if (starts.length === 0) {
    errors.push("workflow has no start node (every node has an incoming edge)");
  }
  if (starts.length > 1) {
    errors.push(
      `workflow must have exactly one start node, found ${starts.length}: ${starts
        .map((n) => n.id)
        .join(", ")}`
    );
  }

  // cycle check (Kahn's algorithm): peel off nodes that have no incoming
  // arrows. If some nodes can never be peeled off, they are inside a cycle.
  if (starts.length > 0) {
    const left = new Map(incoming);
    const queue = starts.map((n) => n.id);
    let seen = 0;

    while (queue.length) {
      const id = queue.shift();
      seen++;
      for (const e of edges) {
        if (e.from !== id) continue;
        left.set(e.to, left.get(e.to) - 1);
        if (left.get(e.to) === 0) queue.push(e.to);
      }
    }

    if (seen < nodes.length) {
      errors.push("workflow contains a cycle (loops are not supported yet)");
    }
  }

  return errors;
}

function validateWorkflow(body) {
  const errors = [];
  const nodes = Array.isArray(body.nodes) ? body.nodes : [];
  const edges = Array.isArray(body.edges) ? body.edges : [];

  if (!body.name || !String(body.name).trim()) errors.push("name is required");
  
  const triggerType = body.trigger && body.trigger.type;
  if (triggerType && !["manual", "webhook", "cron"].includes(triggerType)) {
    errors.push(`unknown trigger type "${triggerType}"`);
  }
  if (triggerType === "cron") {
    const cronError = checkCronConfig(body.trigger.config);
    if (cronError) errors.push(cronError);
  }

  const ids = new Set();
  for (const n of nodes) {
    if (!n.id) {
      errors.push("every node needs an id");
      continue;
    }
    if (ids.has(n.id)) errors.push(`duplicate node id ${n.id}`);
    

    ids.add(n.id);
    if (n.position !== undefined) {
      const p = n.position;
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
        errors.push(`node ${n.id} has an invalid position`);
      }
    }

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

  // structure checks only make sense when the basics above are fine
  if (errors.length === 0) {
    errors.push(...checkStructure(nodes, edges));
  }

  return errors;
}

module.exports = { validateWorkflow };


