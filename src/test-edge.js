


require("dotenv").config();
const http = require("http");
const mongoose = require("mongoose");
const Workflow = require("./models/Workflow");
const Execution = require("./models/Execution");
const { runWorkflow } = require("./engine/runWorkflow");
const { validateWorkflow } = require("./engine/validate");

let passed = 0;
let failed = 0;

function check(name, condition, extra = "") {
  if (condition) {
    passed++;
    console.log(`PASS  ${name}`);
  } else {
    failed++;
    console.log(`FAIL  ${name} ${extra}`);
  }
}

const logNode = (id, message) => ({ id, type: "log", config: { message } });

function validationTests() {
  const base = { name: "v", trigger: { type: "manual" } };

  let errs = validateWorkflow({
    ...base,
    nodes: [logNode("n1", "a"), logNode("n2", "b")],
    edges: [{ from: "n1", to: "n2" }, { from: "n2", to: "n1" }],
  });
  check("validate: no start node is rejected", errs.some((e) => e.includes("no start node")), JSON.stringify(errs));

  errs = validateWorkflow({
    ...base,
    nodes: [logNode("n1", "a"), logNode("n2", "b")],
    edges: [],
  });
  check("validate: two start nodes are rejected", errs.some((e) => e.includes("exactly one start node")), JSON.stringify(errs));

  errs = validateWorkflow({
    ...base,
    nodes: [logNode("n1", "a"), logNode("n2", "b"), logNode("n3", "c")],
    edges: [
      { from: "n1", to: "n2" },
      { from: "n2", to: "n3" },
      { from: "n3", to: "n2" },
    ],
  });
  check("validate: cycle is rejected", errs.some((e) => e.includes("cycle")), JSON.stringify(errs));

  errs = validateWorkflow({
    ...base,
    nodes: [logNode("n1", "a"), logNode("n2", "b")],
    edges: [{ from: "n1", to: "n2" }],
  });
  check("validate: a good workflow passes", errs.length === 0, JSON.stringify(errs));
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI);

  const bigBody = JSON.stringify({ n: 300000, data: "x".repeat(300000) });
  const server = http.createServer((req, res) => {
    if (req.url === "/hang") return; // never answers
    if (req.url === "/big") {
      res.setHeader("Content-Type", "application/json");
      return res.end(bigBody);
    }
    res.end("{}");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  const created = [];
  async function make(name, nodes, edges) {
    const wf = await Workflow.create({
      name: `edge-${name}`,
      trigger: { type: "manual" },
      nodes,
      edges,
    });
    created.push(wf._id);
    return wf;
  }

  try {
    console.log("--- validation ---");
    validationTests();

    console.log("--- engine ---");

    // cycle saved directly in the DB (bypassing validation) to test the engine itself
    let wf = await make(
      "cycle",
      [logNode("n1", "a"), logNode("n2", "b"), logNode("n3", "c")],
      [
        { from: "n1", to: "n2" },
        { from: "n2", to: "n3" },
        { from: "n3", to: "n2" },
      ]
    );
    let ex = await runWorkflow(wf._id, {});
    check("engine: cycle stops the run", ex.status === "failed" && ex.error.includes("Cycle detected"), ex.error);

    wf = await make(
      "missing-template-whole",
      [logNode("n1", "start"), { id: "n2", type: "http", config: { url: "{{n1.output.nope}}" } }],
      [{ from: "n1", to: "n2" }]
    );
    ex = await runWorkflow(wf._id, {});
    check("engine: missing whole template fails cleanly", ex.status === "failed" && ex.error.includes("needs a url"), ex.error);

    wf = await make(
      "missing-template-text",
      [logNode("n1", "x"), logNode("n2", "Hi {{n1.output.nope}}!")],
      [{ from: "n1", to: "n2" }]
    );
    ex = await runWorkflow(wf._id, {});
    check("engine: missing template inside text becomes empty", ex.status === "success" && ex.steps[1].output.message === "Hi !", JSON.stringify(ex.steps[1]));

    wf = await make(
      "no-matching-edge",
      [
        { id: "n1", type: "condition", config: { left: 1, operator: "==", right: 1 } },
        logNode("n2", "never runs"),
      ],
      [{ from: "n1", to: "n2", label: "false" }]
    );
    ex = await runWorkflow(wf._id, {});
    check("engine: condition with no matching edge ends the run", ex.status === "success" && ex.steps.length === 1, `${ex.status} ${ex.steps.length}`);

    console.log("--- http node ---");

    wf = await make(
      "timeout",
      [{ id: "n1", type: "http", config: { url: `${base}/hang`, timeoutMs: 500, maxAttempts: 1 } }],
      []
    );
    const t0 = Date.now();
    ex = await runWorkflow(wf._id, {});
    const elapsed = Date.now() - t0;
    check("http: hanging server times out", ex.status === "failed" && ex.error.includes("timed out") && elapsed < 3000, `${ex.error} ${elapsed}ms`);

    wf = await make(
      "big-output",
      [
        { id: "n1", type: "http", config: { url: `${base}/big` } },
        logNode("n2", "n={{n1.output.body.n}}"),
      ],
      [{ from: "n1", to: "n2" }]
    );
    ex = await runWorkflow(wf._id, {});
    check("http: big output is stored as a preview", ex.status === "success" && ex.steps[0].output.truncated === true, ex.error || "");
    check("http: later nodes still get the full output", ex.steps[1] && ex.steps[1].output.message === "n=300000", JSON.stringify(ex.steps[1]));
  } finally {
    server.closeAllConnections();
    server.close();
    await Execution.deleteMany({ workflowId: { $in: created } });
    await Workflow.deleteMany({ _id: { $in: created } });
    await mongoose.disconnect();
  }

  console.log(`\n${passed} passed, ${failed} failed`);
}

main();




