


const Workflow = require("../models/Workflow");
const Execution = require("../models/Execution");
const { getExecutor } = require("../nodes");
const { resolveTemplates } = require("./template");

// the start node is the one nobody points to
function findStartNode(nodes, edges) {
  const targets = new Set(edges.map((e) => e.to));
  return nodes.find((n) => !targets.has(n.id));
}

async function runWorkflow(workflowId, triggerData = {}) {
  const workflow = await Workflow.findById(workflowId).lean();
  if (!workflow) throw new Error("Workflow not found");

  const execution = await Execution.create({
    workflowId,
    status: "running",
    steps: [],
  });

  const nodeMap = new Map(workflow.nodes.map((n) => [n.id, n]));
  const context = { trigger: triggerData, nodes: {} };
  const visited = new Set();

  let current = findStartNode(workflow.nodes, workflow.edges);

  try {
    if (!current) throw new Error("Workflow has no start node");

    while (current) {
      if (visited.has(current.id)) {
        throw new Error(`Cycle detected at node ${current.id}`);
      }
      visited.add(current.id);

      const config = resolveTemplates(current.config || {}, context);

      try {
        const output = await getExecutor(current.type)(config, context);
        context.nodes[current.id] = { output };
        execution.steps.push({
          nodeId: current.id,
          status: "success",
          input: config,
          output,
        });
      } catch (err) {
        execution.steps.push({
          nodeId: current.id,
          status: "failed",
          input: config,
          error: err.message,
        });
        throw err;
      }

      const edge = workflow.edges.find((e) => e.from === current.id);
      current = edge ? nodeMap.get(edge.to) : null;
    }

    execution.status = "success";
  } catch (err) {
    execution.status = "failed";
  }

  await execution.save();
  return execution;
}

module.exports = { runWorkflow };


