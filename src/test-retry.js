


require("dotenv").config();
const http = require("http");
const mongoose = require("mongoose");
const Workflow = require("./models/Workflow");
const Execution = require("./models/Execution");
const { runWorkflow } = require("./engine/runWorkflow");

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

async function main() {
  await mongoose.connect(process.env.MONGO_URI);

  // counts how many times each URL was called
  const hits = {};
  const server = http.createServer((req, res) => {
    hits[req.url] = (hits[req.url] || 0) + 1;

    if (req.url === "/hang") return; // never answers

    if (req.url === "/flaky") {
      if (hits[req.url] <= 2) {
        res.statusCode = 503;
        return res.end("busy");
      }
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ ok: true }));
    }
    if (req.url.startsWith("/down")) {
      res.statusCode = 503;
      return res.end("down");
    }
    if (req.url === "/missing") {
      res.statusCode = 404;
      return res.end("nope");
    }

    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ ok: true }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  const created = [];
  async function make(name, nodes, edges = []) {
    const wf = await Workflow.create({
      name: `retry-${name}`,
      trigger: { type: "manual" },
      nodes,
      edges,
    });
    created.push(wf._id);
    return wf;
  }

  // one http node, short delays so the test is fast
  async function runHttp(name, path, extra = {}) {
    const wf = await make(name, [
      { id: "n1", type: "http", config: { url: base + path, retryDelayMs: 50, ...extra } },
    ]);
    return runWorkflow(wf._id, {});
  }

  try {
    let ex = await runHttp("ok", "/ok");
    check("normal call uses 1 attempt", ex.status === "success" && ex.steps[0].attempts === 1 && hits["/ok"] === 1, `attempts ${ex.steps[0].attempts}`);

    ex = await runHttp("flaky", "/flaky");
    check("flaky server succeeds after 2 retries", ex.status === "success" && ex.steps[0].attempts === 3 && hits["/flaky"] === 3, `attempts ${ex.steps[0].attempts} hits ${hits["/flaky"]}`);

    ex = await runHttp("down", "/down-a");
    check("permanent 503 fails after 3 attempts", ex.status === "failed" && ex.steps[0].attempts === 3 && hits["/down-a"] === 3 && ex.error.includes("503"), `attempts ${ex.steps[0].attempts} hits ${hits["/down-a"]} ${ex.error}`);

    ex = await runHttp("missing", "/missing");
    check("404 is not retried", ex.status === "failed" && ex.steps[0].attempts === 1 && hits["/missing"] === 1, `attempts ${ex.steps[0].attempts} hits ${hits["/missing"]}`);

    ex = await runHttp("hang", "/hang", { timeoutMs: 200, maxAttempts: 2 });
    check("timeout is retried", ex.status === "failed" && ex.steps[0].attempts === 2 && hits["/hang"] === 2 && ex.error.includes("timed out"), `attempts ${ex.steps[0].attempts} hits ${hits["/hang"]} ${ex.error}`);

    ex = await runHttp("noretry", "/down-b", { maxAttempts: 1 });
    check("maxAttempts 1 turns retries off", ex.status === "failed" && ex.steps[0].attempts === 1 && hits["/down-b"] === 1, `attempts ${ex.steps[0].attempts} hits ${hits["/down-b"]}`);

    const t0 = Date.now();
    ex = await runHttp("backoff", "/down-c", { retryDelayMs: 100 });
    const elapsed = Date.now() - t0;
    check("backoff waits grow (100ms, then 200ms)", ex.steps[0].attempts === 3 && elapsed >= 300 && elapsed < 3000, `${elapsed}ms`);

    const wf = await make("badop", [
      { id: "n1", type: "condition", config: { left: 1, operator: "??", right: 1 } },
    ]);
    ex = await runWorkflow(wf._id, {});
    check("non http errors are not retried", ex.status === "failed" && ex.steps[0].attempts === 1 && ex.error.includes("Unknown operator"), ex.error);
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


