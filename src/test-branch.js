


require("dotenv").config();
const mongoose = require("mongoose");
const Workflow = require("./models/Workflow");
const { runWorkflow } = require("./engine/runWorkflow");

function buildWorkflow(name, threshold, url) {
  return Workflow.create({
    name,
    trigger: { type: "manual" },
    nodes: [
      { id: "n1", type: "http", config: { url } },
      {
        id: "n2",
        type: "condition",
        config: { left: "{{n1.output.body.public_repos}}", operator: ">", right: threshold },
      },
      { id: "n3", type: "log", config: { message: "TRUE branch: many repos" } },
      { id: "n4", type: "log", config: { message: "FALSE branch: few repos" } },
    ],
    edges: [
      { from: "n1", to: "n2" },
      { from: "n2", to: "n3", label: "true" },
      { from: "n2", to: "n4", label: "false" },
    ],
  });
}

async function run(label, wf) {
  const ex = await runWorkflow(wf._id, {});
  const path = ex.steps.map((s) => `${s.nodeId}:${s.status}`).join(" -> ");
  console.log(`${label}: ${ex.status} | ${path}${ex.error ? " | error: " + ex.error : ""}`);
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  const ok = "https://api.github.com/users/octocat";

  await run("TRUE path ", await buildWorkflow("t1", 5, ok));
  await run("FALSE path", await buildWorkflow("t2", 100, ok));
  await run("FAILURE   ", await buildWorkflow("t3", 5, "https://api.github.com/nope-xyz-123"));

  await mongoose.disconnect();
}

main();