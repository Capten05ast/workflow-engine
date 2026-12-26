


const Workflow = require("../models/Workflow");
const Execution = require("../models/Execution");
const { getExecutor } = require("../nodes");
const { resolveTemplates } = require("./template");

const MAX_STORED_CHARS = 100 * 1024;

const DEFAULT_MAX_ATTEMPTS = 3;
const MAX_ATTEMPTS_LIMIT = 5;
const BASE_DELAY_MS = 1000;
const MAX_DELAY_MS = 30000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// runs one node. If it fails with a retryable error, waits (exponential
// backoff + jitter) and tries again, up to maxAttempts.
// Per node settings (in the node's config): maxAttempts, retryDelayMs.
async function runWithRetry(executor, config, context) {
  const maxAttempts = Math.min(
    Math.max(Math.floor(Number(config.maxAttempts)) || DEFAULT_MAX_ATTEMPTS, 1),
    MAX_ATTEMPTS_LIMIT
  );
  const baseDelay = Number(config.retryDelayMs) || BASE_DELAY_MS;

  let attempt = 0;
  while (true) {
    attempt++;
    try {
      const output = await executor(config, context);
      return { output, attempts: attempt };
    } catch (err) {
      const canRetry = err.retryable === true && attempt < maxAttempts;
      if (!canRetry) {
        err.attempts = attempt;
        throw err;
      }
      const delay = Math.min(baseDelay * 2 ** (attempt - 1), MAX_DELAY_MS);
      const wait = delay + Math.floor(Math.random() * delay * 0.2);
      console.log(
        `Retry: attempt ${attempt}/${maxAttempts} failed (${err.message}), waiting ${wait}ms`
      );
      await sleep(wait);
    }
  }
}

// big values are stored as a short preview, so one huge response
// cannot break the save. Later nodes still use the full value from context.
function forStorage(value) {
  if (value === undefined) return value;
  let text;
  try {
    text = JSON.stringify(value);
  } catch {
    return { truncated: true, reason: "value could not be serialized" };
  }
  if (text === undefined || text.length <= MAX_STORED_CHARS) return value;
  return { truncated: true, size: text.length, preview: text.slice(0, 2000) };
}

// the start node is the one nobody points to
function findStartNode(nodes, edges) {
  const targets = new Set(edges.map((e) => e.to));
  return nodes.find((n) => !targets.has(n.id));
}

// normal nodes follow their first edge, condition nodes follow the edge
// whose label matches the result ("true" or "false")
function pickNextEdge(node, edges, output) {
  const outgoing = edges.filter((e) => e.from === node.id);
  if (outgoing.length === 0) return null;

  if (node.type === "condition") {
    const label = String(output.result);
    return outgoing.find((e) => e.label === label) || null;
  }
  return outgoing[0];
}

// executionId is optional: the queue passes the id of an Execution that the
// API already created (status "queued"). Without it, a new one is created.
async function runWorkflow(workflowId, triggerData = {}, executionId = null, source = null) {
  let execution = null;

  if (executionId) {
    execution = await Execution.findById(executionId);
    
    if (!execution) throw new Error("Execution not found");
    // a run that already finished (or was marked failed because the queue was
    // unavailable) must never start again from a late or duplicate job
    if (execution.status === "success" || execution.status === "failed") {
      console.log(`Skipping execution ${executionId}: already ${execution.status}`);
      return execution;
    }
    execution.status = "running";
    execution.error = undefined;
    execution.steps = [];
    await execution.save();
  }

  const workflow = await Workflow.findById(workflowId).lean();
  if (!workflow) {
    if (execution) {
      execution.status = "failed";
      execution.error = "Workflow not found";
      await execution.save();
    }
    throw new Error("Workflow not found");
  }

  if (!execution) {
    execution = await Execution.create({
      workflowId,
      status: "running",
      source,
      steps: [],
    });
  }

  const startedAt = Date.now();
  const nodeMap = new Map(workflow.nodes.map((n) => [n.id, n]));
  // userId tells the email and AI nodes whose daily limits and rules apply
  const context = { trigger: triggerData, nodes: {}, userId: workflow.userId };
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
      const stepStart = Date.now();
      let output;
      let attempts;

      try {
        ({ output, attempts } = await runWithRetry(
          getExecutor(current.type),
          config,
          context
        ));
      } catch (err) {
        execution.steps.push({
          nodeId: current.id,
          type: current.type,
          status: "failed",
          attempts: err.attempts || 1,
          input: forStorage(config),
          error: err.message,
          durationMs: Date.now() - stepStart,
        });
        throw err;
      }

      context.nodes[current.id] = { output };
      execution.steps.push({
        nodeId: current.id,
        type: current.type,
        status: "success",
        attempts,
        input: forStorage(config),
        output: forStorage(output),
        durationMs: Date.now() - stepStart,
      });

            // save after every step, so the run page can show progress while it runs
      await execution.save();

      const edge = pickNextEdge(current, workflow.edges, output);
      if (edge && !nodeMap.has(edge.to)) {
        throw new Error(`Edge points to missing node ${edge.to}`);
      }
      current = edge ? nodeMap.get(edge.to) : null;
    }

    execution.status = "success";
  } catch (err) {
    execution.status = "failed";
    execution.error = err.message;
  }

  execution.durationMs = Date.now() - startedAt;
  await execution.save();
  return execution;
}

module.exports = { runWorkflow };



